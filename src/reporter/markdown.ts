import { USD_TO_INR } from "../pricing/aws.ts";
import type { CostReport } from "../types.ts";

const fmtUsd = (n: number, signed = false) =>
	`${signed ? (n >= 0 ? "+" : "-") : n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;

export function formatMarkdownReport(report: CostReport): string {
	const icon = report.overBudget ? "🚨" : report.totalDeltaUsd <= 0 ? "✅" : "💰";
	const inrDelta = (report.totalDeltaUsd * USD_TO_INR).toFixed(0);
	const lines: string[] = [
		`## ${icon} Terraform Monthly Cost Prediction`,
		"",
		`| Action | Resource | Details | Before / mo | After / mo | Delta / mo |`,
		`|---|---|---|---:|---:|---:|`,
	];

	for (const i of report.items) {
		const delta = i.supported ? `**${fmtUsd(i.deltaMonthlyUsd, true)}**` : "_unsupported_";
		lines.push(
			`| \`${i.action}\` | \`${i.address}\` | ${i.details} | ${fmtUsd(i.beforeMonthlyUsd)} | ${fmtUsd(i.afterMonthlyUsd)} | ${delta} |`
		);
	}

	lines.push("");
	lines.push(
		`**Net monthly impact:** ${fmtUsd(report.totalDeltaUsd, true)}/mo (~₹${Number(inrDelta) >= 0 ? "+" : ""}${inrDelta}/mo) · Before: ${fmtUsd(report.totalBeforeUsd)} → After: ${fmtUsd(report.totalAfterUsd)}`
	);

	if (report.budgetLimitUsd !== null) {
		lines.push("");
		lines.push(
			report.overBudget
				? `> ⚠️ **Budget check failed:** Monthly increase exceeds your +$${report.budgetLimitUsd.toFixed(2)}/mo limit.`
				: `> ✅ **Budget check passed:** Within your +$${report.budgetLimitUsd.toFixed(2)}/mo limit.`
		);
	}
	return lines.join("\n");
}
