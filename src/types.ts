export type ChangeAction = "create" | "delete" | "update" | "replace" | "no-op";

export interface ResourceChange {
	address: string;
	type: string;
	name: string;
	action: ChangeAction;
	before: Record<string, unknown> | null;
	after: Record<string, unknown> | null;
}

export interface PriceEstimate {
	monthlyUsd: number;
	supported: boolean;
	details: string;
}

export interface ResourceCostDiff {
	address: string;
	type: string;
	action: ChangeAction;
	beforeMonthlyUsd: number;
	afterMonthlyUsd: number;
	deltaMonthlyUsd: number;
	supported: boolean;
	details: string;
}

export interface CostReport {
	items: ResourceCostDiff[];
	totalBeforeUsd: number;
	totalAfterUsd: number;
	totalDeltaUsd: number;
	unsupportedCount: number;
	budgetLimitUsd: number | null;
	overBudget: boolean;
}
