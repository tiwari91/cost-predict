import { USD_TO_INR } from "../pricing/aws.ts";
import type { CostReport } from "../types.ts";

function fmtMoney(usd: number, currency: "USD" | "INR", signed = false): string {
	const val = currency === "INR" ? usd * USD_TO_INR : usd;
	const sym = currency === "INR" ? "₹" : "$";
	const abs = Math.abs(val).toFixed(2);
	if (!signed) return `${sym}${abs}`;
	return val >= 0 ? `+${sym}${abs}` : `-${sym}${abs}`;
}

export function formatTerminalReport(report: CostReport, currency: "USD" | "INR" = "USD"): string {
	const lines: string[] = [];
	lines.push("");
	lines.push("cost-predict — Monthly AWS Cost Diff");
	lines.push("=".repeat(82));
	lines.push(
		`${"Action".padEnd(9)} ${"Resource".padEnd(32)} ${"Spec".padEnd(24)} ${"Delta/mo".padStart(14)}`
	);
	lines.push("-".repeat(82));

	for (const item of report.items) {
		const act = item.action.toUpperCase().padEnd(9);
		const addr = item.address.length > 31 ? item.address.slice(0, 28) + "..." : item.address.padEnd(32);
		const spec = item.details.length > 23 ? item.details.slice(0, 20) + "..." : item.details.padEnd(24);
		const delta = item.supported ? fmtMoney(item.deltaMonthlyUsd, currency, true).padStart(14) : "n/a".padStart(14);
		lines.push(`${act} ${addr} ${spec} ${delta}`);
	}

	lines.push("-".repeat(82));
	lines.push(
		`Before: ${fmtMoney(report.totalBeforeUsd, currency)}/mo  |  After: ${fmtMoney(report.totalAfterUsd, currency)}/mo  |  Net Change: ${fmtMoney(report.totalDeltaUsd, currency, true)}/mo`
	);
	if (currency === "USD") {
		lines.push(`Approx INR delta: ${fmtMoney(report.totalDeltaUsd, "INR", true)}/mo (at ₹${USD_TO_INR}/$)`);
	}
	if (report.unsupportedCount > 0) {
		lines.push(`Note: ${report.unsupportedCount} resource(s) are not priced yet (counted as $0).`);
	}
	if (report.budgetLimitUsd !== null) {
		const status = report.overBudget
			? `BUDGET EXCEEDED: Net increase (${fmtMoney(report.totalDeltaUsd, "USD", true)}/mo) is above limit ($${report.budgetLimitUsd.toFixed(2)}/mo)!`
			: `BUDGET OK: Within +$${report.budgetLimitUsd.toFixed(2)}/mo limit.`;
		lines.push(status);
	}
	lines.push("");
	return lines.join("\n");
}
