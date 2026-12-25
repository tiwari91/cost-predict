import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseTerraformPlan } from "../src/parsers/terraform.ts";
import { calculateCostReport } from "../src/diff/calculator.ts";
import { runCli } from "../src/cli.ts";

const CREATE_FIXTURE = path.resolve("fixtures/sample-plan-create.json");
const OPT_FIXTURE = path.resolve("fixtures/sample-plan-optimize.json");

test("parses Terraform create plan and calculates accurate monthly AWS cost", () => {
	const changes = parseTerraformPlan(fs.readFileSync(CREATE_FIXTURE, "utf8"));
	assert.equal(changes.length, 5);
	const report = calculateCostReport(changes, 150);
	assert.equal(report.totalBeforeUsd, 0);
	assert.ok(report.totalAfterUsd > 240, `Expected >$240/mo, got ${report.totalAfterUsd}`);
	assert.equal(report.overBudget, true);
	assert.equal(report.unsupportedCount, 0);
});

test("detects cost savings when downsizing EC2 and deleting a NAT Gateway", () => {
	const changes = parseTerraformPlan(fs.readFileSync(OPT_FIXTURE, "utf8"));
	const report = calculateCostReport(changes, 50);
	assert.ok(report.totalDeltaUsd < -150, `Expected big savings, got ${report.totalDeltaUsd}`);
	assert.equal(report.overBudget, false);
});

test("CLI returns exit code 2 when over budget and renders Markdown PR comment", () => {
	const over = runCli([CREATE_FIXTURE, "--format", "markdown", "--budget", "100"]);
	assert.equal(over.exitCode, 2);
	assert.match(over.output, /Terraform Monthly Cost Prediction/);
	assert.match(over.output, /Budget check failed/);

	const ok = runCli([OPT_FIXTURE, "--format", "json", "--budget", "50"]);
	assert.equal(ok.exitCode, 0);
	const parsed = JSON.parse(ok.output);
	assert.equal(parsed.overBudget, false);
});

test("parses Kubernetes Deployment/StatefulSet YAML and diffs replica scaling cost", () => {
	const beforeFile = path.resolve("fixtures/k8s-deployment.yaml");
	const afterFile = path.resolve("fixtures/k8s-scaled.yaml");

	const single = runCli([beforeFile, "--format", "json"]);
	assert.equal(single.exitCode, 0);
	const singleReport = JSON.parse(single.output);
	assert.equal(singleReport.items.length, 2);
	assert.ok(singleReport.totalAfterUsd > 40, `Expected >$40/mo, got ${singleReport.totalAfterUsd}`);

	const diff = runCli([beforeFile, afterFile, "--format", "json", "--budget", "150"]);
	assert.equal(diff.exitCode, 2);
	const diffReport = JSON.parse(diff.output);
	assert.equal(diffReport.overBudget, true);
	assert.ok(diffReport.totalDeltaUsd > 150, `Expected >$150/mo scaling delta, got ${diffReport.totalDeltaUsd}`);
});

test("pricing cache saves and reloads custom regional overrides cleanly", async () => {
	const { loadCachedPrices, saveCachedPrices } = await import("../src/pricing/live.ts");
	const tmpCache = path.resolve(".tmp-test-cache.json");
	try {
		saveCachedPrices({ updatedAt: "2026-12-25", region: "ap-south-1", ec2HourlyUsd: { "t3.micro": 0.0112 }, rdsHourlyUsd: {} }, tmpCache);
		const loaded = loadCachedPrices(tmpCache);
		assert.equal(loaded?.region, "ap-south-1");
		assert.equal(loaded?.ec2HourlyUsd["t3.micro"], 0.0112);
	} finally {
		if (fs.existsSync(tmpCache)) fs.unlinkSync(tmpCache);
	}
});
