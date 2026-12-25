import type { ChangeAction, ResourceChange } from "../types.ts";

interface RawTerraformChange {
	actions?: string[];
	before?: Record<string, unknown> | null;
	after?: Record<string, unknown> | null;
}

interface RawTerraformResource {
	address?: string;
	type?: string;
	name?: string;
	change?: RawTerraformChange;
}

interface RawTerraformPlan {
	resource_changes?: RawTerraformResource[];
}

function mapActions(actions: string[] = []): ChangeAction {
	if (actions.length === 2 && actions.includes("create") && actions.includes("delete")) {
		return "replace";
	}
	if (actions.includes("create")) return "create";
	if (actions.includes("delete")) return "delete";
	if (actions.includes("update")) return "update";
	return "no-op";
}

export function parseTerraformPlan(rawJson: string): ResourceChange[] {
	const parsed = JSON.parse(rawJson) as RawTerraformPlan;
	if (!parsed || !Array.isArray(parsed.resource_changes)) {
		throw new Error("Invalid Terraform plan JSON: missing 'resource_changes' array.");
	}

	const changes: ResourceChange[] = [];
	for (const rc of parsed.resource_changes) {
		if (!rc.address || !rc.type || !rc.change) continue;
		const action = mapActions(rc.change.actions);
		if (action === "no-op") continue;
		changes.push({
			address: rc.address,
			type: rc.type,
			name: rc.name || rc.address,
			action,
			before: rc.change.before ?? null,
			after: rc.change.after ?? null,
		});
	}
	return changes;
}
