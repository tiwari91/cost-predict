import type { ResourceChange } from "../types.ts";

export interface K8sWorkload {
	kind: string;
	name: string;
	namespace: string;
	replicas: number;
	cpuCoresPerPod: number;
	memoryGiBPerPod: number;
}

export function parseCpuToCores(val: string | undefined): number {
	if (!val) return 0.25;
	const s = val.trim().replace(/^["']|["']$/g, "");
	if (s.endsWith("m")) {
		const n = Number(s.slice(0, -1));
		return Number.isFinite(n) ? n / 1000 : 0.25;
	}
	const n = Number(s);
	return Number.isFinite(n) ? n : 0.25;
}

export function parseMemoryToGiB(val: string | undefined): number {
	if (!val) return 0.5;
	const s = val.trim().replace(/^["']|["']$/g, "");
	const m = /^([\d.]+)\s*(Ki|Mi|Gi|Ti|K|M|G|T)?$/i.exec(s);
	if (!m) return 0.5;
	const n = Number(m[1]);
	const unit = (m[2] || "").toLowerCase();
	if (unit === "ki" || unit === "k") return n / (1024 * 1024);
	if (unit === "mi" || unit === "m") return n / 1024;
	if (unit === "gi" || unit === "g") return n;
	if (unit === "ti" || unit === "t") return n * 1024;
	return n / (1024 ** 3);
}

// Lightweight zero-dependency YAML extractor for Kubernetes workloads (Deployment, StatefulSet, DaemonSet).
export function parseK8sManifests(rawYaml: string): K8sWorkload[] {
	const docs = rawYaml.split(/^---\s*$/m).map(d => d.trim()).filter(Boolean);
	const out: K8sWorkload[] = [];

	for (const doc of docs) {
		const kind = /^kind:\s*(\S+)/m.exec(doc)?.[1]?.trim();
		if (!kind || ![ "Deployment", "StatefulSet", "DaemonSet" ].includes(kind)) continue;

		const metaBlock = /^metadata:\s*\n((?:[ \t]+.*\n?)*)/m.exec(doc)?.[1] || "";
		const name = /^\s+name:\s*(\S+)/m.exec(metaBlock)?.[1]?.trim() || "unnamed";
		const namespace = /^\s+namespace:\s*(\S+)/m.exec(metaBlock)?.[1]?.trim() || "default";

		const repMatch = /^\s+replicas:\s*(\d+)/m.exec(doc);
		const replicas = kind === "DaemonSet" ? 3 : repMatch ? Number(repMatch[1]) : 1;

		// Sum CPU and memory requests across all containers in the pod spec
		let cpuTotal = 0;
		let memTotal = 0;
		const reqBlocks = [ ...doc.matchAll(/requests:\s*\n((?:[ \t]+(?:cpu|memory):.*\n?)+)/g) ];
		if (reqBlocks.length > 0) {
			for (const rb of reqBlocks) {
				const block = rb[1];
				const cpu = /cpu:\s*([^\s#]+)/.exec(block)?.[1];
				const mem = /memory:\s*([^\s#]+)/.exec(block)?.[1];
				cpuTotal += parseCpuToCores(cpu);
				memTotal += parseMemoryToGiB(mem);
			}
		} else {
			cpuTotal = 0.25;
			memTotal = 0.5;
		}

		out.push({
			kind,
			name,
			namespace,
			replicas,
			cpuCoresPerPod: Math.round(cpuTotal * 1000) / 1000,
			memoryGiBPerPod: Math.round(memTotal * 1000) / 1000,
		});
	}

	return out;
}

export function k8sWorkloadsToChanges(afterWorkloads: K8sWorkload[], beforeWorkloads: K8sWorkload[] = []): ResourceChange[] {
	const beforeMap = new Map(beforeWorkloads.map(w => [ `${w.namespace}/${w.kind.toLowerCase()}/${w.name}`, w ]));
	const afterMap = new Map(afterWorkloads.map(w => [ `${w.namespace}/${w.kind.toLowerCase()}/${w.name}`, w ]));
	const allKeys = new Set([ ...beforeMap.keys(), ...afterMap.keys() ]);

	const changes: ResourceChange[] = [];
	for (const key of allKeys) {
		const b = beforeMap.get(key) || null;
		const a = afterMap.get(key) || null;
		const w = a || b!;
		const action = !b ? "create" : !a ? "delete" : "update";
		const toAttrs = (x: K8sWorkload | null) =>
			x ? { replicas: x.replicas, cpu_cores: x.cpuCoresPerPod, memory_gib: x.memoryGiBPerPod, kind: x.kind } : null;

		changes.push({
			address: `k8s.${key}`,
			type: "k8s_workload",
			name: w.name,
			action,
			before: toAttrs(b),
			after: toAttrs(a),
		});
	}
	return changes;
}
