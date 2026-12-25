import { estimateAwsResource } from "../pricing/aws.ts";
import type { CostReport, ResourceChange, ResourceCostDiff } from "../types.ts";

const round2 = (n: number) => Math.round(n * 100) / 100;

export function calculateCostReport(changes: ResourceChange[], budgetLimitUsd: number | null = null): CostReport {
	const items: ResourceCostDiff[] = [];
	let totalBeforeUsd = 0;
	let totalAfterUsd = 0;
	let unsupportedCount = 0;

	for (const ch of changes) {
		const beforeEst = ch.action === "create" ? { monthlyUsd: 0, supported: true, details: "" } : estimateAwsResource(ch.type, ch.before);
		const afterEst = ch.action === "delete" ? { monthlyUsd: 0, supported: true, details: "" } : estimateAwsResource(ch.type, ch.after);
		const supported = beforeEst.supported && afterEst.supported;
		if (!supported) unsupportedCount++;

		const beforeMonthlyUsd = round2(beforeEst.monthlyUsd);
		const afterMonthlyUsd = round2(afterEst.monthlyUsd);
		const deltaMonthlyUsd = round2(afterMonthlyUsd - beforeMonthlyUsd);
		const details = ch.action === "delete" ? beforeEst.details : afterEst.details;

		totalBeforeUsd += beforeMonthlyUsd;
		totalAfterUsd += afterMonthlyUsd;

		items.push({
			address: ch.address,
			type: ch.type,
			action: ch.action,
			beforeMonthlyUsd,
			afterMonthlyUsd,
			deltaMonthlyUsd,
			supported,
			details,
		});
	}

	totalBeforeUsd = round2(totalBeforeUsd);
	totalAfterUsd = round2(totalAfterUsd);
	const totalDeltaUsd = round2(totalAfterUsd - totalBeforeUsd);
	const overBudget = budgetLimitUsd !== null && totalDeltaUsd > budgetLimitUsd;

	return {
		items,
		totalBeforeUsd,
		totalAfterUsd,
		totalDeltaUsd,
		unsupportedCount,
		budgetLimitUsd,
		overBudget,
	};
}
