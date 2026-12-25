#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseTerraformPlan } from "./parsers/terraform.ts";
import { parseTerraformHclPath } from "./parsers/hcl.ts";
import { k8sWorkloadsToChanges, parseK8sManifests } from "./parsers/kubernetes.ts";
import { calculateCostReport } from "./diff/calculator.ts";
import { formatTerminalReport } from "./reporter/terminal.ts";
import { formatMarkdownReport } from "./reporter/markdown.ts";
import { refreshAwsPrices } from "./pricing/live.ts";

function printHelp() {
	console.log(`Usage: cost-predict <plan.json | manifest.yaml> [after.yaml] [options]

Options:
  --format <table|markdown|json>   Output format (default: table)
  --currency <USD|INR>             Currency for table output (default: USD)
  --budget <number>                Fail (exit code 2) if monthly USD increase exceeds limit
  --refresh-prices                 Fetch latest AWS pricing index and update local cache
  -h, --help                       Show this help`);
}

function isYamlFile(filePath: string): boolean {
	const ext = path.extname(filePath).toLowerCase();
	return ext === ".yaml" || ext === ".yml";
}

export function runCli(argv: string[]): { exitCode: number; output: string } {
	if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) {
		printHelp();
		return { exitCode: 0, output: "" };
	}

	const files: string[] = [];
	let format: "table" | "markdown" | "json" = "table";
	let currency: "USD" | "INR" = "USD";
	let budget: number | null = null;

	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--format" && argv[i + 1]) {
			const v = argv[++i];
			if (v === "table" || v === "markdown" || v === "json") format = v;
		} else if (a === "--currency" && argv[i + 1]) {
			const v = argv[++i].toUpperCase();
			if (v === "USD" || v === "INR") currency = v;
		} else if (a === "--budget" && argv[i + 1]) {
			const n = Number(argv[++i]);
			if (Number.isFinite(n)) budget = n;
		} else if (!a.startsWith("-")) {
			files.push(a);
		}
	}

	if (files.length === 0) {
		return { exitCode: 1, output: "Error: Please pass a Terraform plan JSON or Kubernetes YAML file.\n" };
	}

	let changes;
	const firstPath = path.resolve(files[0]);
	const isDirOrTf = fs.existsSync(firstPath) && (fs.statSync(firstPath).isDirectory() || firstPath.endsWith(".tf"));
	if (isDirOrTf) {
		changes = parseTerraformHclPath(firstPath);
	} else if (isYamlFile(files[0])) {
		if (files.length >= 2) {
			const before = parseK8sManifests(fs.readFileSync(path.resolve(files[0]), "utf8"));
			const after = parseK8sManifests(fs.readFileSync(path.resolve(files[1]), "utf8"));
			changes = k8sWorkloadsToChanges(after, before);
		} else {
			const after = parseK8sManifests(fs.readFileSync(path.resolve(files[0]), "utf8"));
			changes = k8sWorkloadsToChanges(after, []);
		}
	} else {
		const raw = fs.readFileSync(path.resolve(files[0]), "utf8");
		changes = parseTerraformPlan(raw);
	}

	const report = calculateCostReport(changes, budget);

	const output =
		format === "json"
			? JSON.stringify(report, null, 2)
			: format === "markdown"
				? formatMarkdownReport(report)
				: formatTerminalReport(report, currency);

	return { exitCode: report.overBudget ? 2 : 0, output };
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const args = process.argv.slice(2);
	if (args.includes("--refresh-prices")) {
		refreshAwsPrices()
			.then(r => {
				console.log(`Updated AWS pricing cache (${r.source}, region=${r.cache.region}, updatedAt=${r.cache.updatedAt}).`);
				process.exit(0);
			})
			.catch(err => {
				console.error(`cost-predict error: ${err instanceof Error ? err.message : String(err)}`);
				process.exit(1);
			});
	} else {
		try {
			const res = runCli(args);
			if (res.output) console.log(res.output);
			process.exit(res.exitCode);
		} catch (err) {
			console.error(`cost-predict error: ${err instanceof Error ? err.message : String(err)}`);
			process.exit(1);
		}
	}
}
