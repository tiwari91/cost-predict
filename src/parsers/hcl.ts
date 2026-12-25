import fs from "node:fs";
import path from "node:path";
import type { ResourceChange } from "../types.ts";

function collectTfFiles(target: string): string[] {
	const st = fs.statSync(target);
	if (st.isFile()) return target.endsWith(".tf") ? [ target ] : [];
	const out: string[] = [];
	for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
		if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
		const full = path.join(target, entry.name);
		if (entry.isDirectory()) out.push(...collectTfFiles(full));
		else if (entry.name.endsWith(".tf")) out.push(full);
	}
	return out;
}

function parseSimpleAttrs(body: string): Record<string, unknown> {
	const attrs: Record<string, unknown> = {};
	for (const line of body.split("\n")) {
		const clean = line.replace(/#.*$/, "").trim();
		const m = /^([a-zA-Z0-9_]+)\s*=\s*(.+)$/.exec(clean);
		if (!m) continue;
		const k = m[1], raw = m[2].trim();
		if (raw === "true" || raw === "false") attrs[k] = raw === "true";
		else if (/^\d+(\.\d+)?$/.test(raw)) attrs[k] = Number(raw);
		else if (/^"[^"]*"$/.test(raw)) attrs[k] = raw.slice(1, -1);
	}
	return attrs;
}

// Lightweight zero-dependency HCL scanner for static `.tf` files/directories (no AWS creds needed).
export function parseTerraformHclPath(targetPath: string): ResourceChange[] {
	const files = collectTfFiles(targetPath);
	const changes: ResourceChange[] = [];

	for (const f of files) {
		const text = fs.readFileSync(f, "utf8");
		const re = /^resource\s+"([^"]+)"\s+"([^"]+)"\s*\{/gm;
		let m: RegExpExecArray | null;
		while ((m = re.exec(text)) !== null) {
			const type = m[1];
			const name = m[2];
			let depth = 1;
			let idx = m.index + m[0].length;
			while (idx < text.length && depth > 0) {
				if (text[idx] === "{") depth++;
				else if (text[idx] === "}") depth--;
				idx++;
			}
			const body = text.slice(m.index + m[0].length, idx - 1);
			const rel = path.relative(targetPath, f) || path.basename(f);
			changes.push({
				address: `${type}.${name} (${rel})`,
				type,
				name,
				action: "create",
				before: null,
				after: parseSimpleAttrs(body),
			});
		}
	}
	return changes;
}
