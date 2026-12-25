import { loadCachedPrices } from "./live.ts";
import type { PriceEstimate } from "../types.ts";

const HOURS_PER_MONTH = 730;
export const USD_TO_INR = 87.5;

// Representative us-east-1 on-demand hourly rates (USD/hr)
const EC2_HOURLY_USD: Record<string, number> = {
	"t3.micro": 0.0104,
	"t3.small": 0.0208,
	"t3.medium": 0.0416,
	"t3.large": 0.0832,
	"t3.xlarge": 0.1664,
	"t4g.micro": 0.0084,
	"t4g.small": 0.0168,
	"t4g.medium": 0.0336,
	"m5.large": 0.096,
	"m5.xlarge": 0.192,
	"m6i.large": 0.096,
	"m6i.xlarge": 0.192,
	"c5.large": 0.085,
	"c5.xlarge": 0.17,
	"c6i.large": 0.085,
	"r5.large": 0.126,
};

const RDS_HOURLY_USD: Record<string, number> = {
	"db.t3.micro": 0.017,
	"db.t3.small": 0.034,
	"db.t3.medium": 0.068,
	"db.t4g.micro": 0.016,
	"db.t4g.medium": 0.065,
	"db.m5.large": 0.171,
	"db.m6i.large": 0.171,
	"db.r5.large": 0.24,
};

const EBS_GB_MONTHLY_USD: Record<string, number> = {
	gp3: 0.08,
	gp2: 0.1,
	io1: 0.125,
	io2: 0.125,
	st1: 0.045,
	sc1: 0.015,
};

function num(val: unknown, fallback: number): number {
	return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

function str(val: unknown, fallback: string): string {
	return typeof val === "string" && val.length > 0 ? val : fallback;
}

export function estimateAwsResource(type: string, attrs: Record<string, unknown> | null): PriceEstimate {
	if (!attrs) return { monthlyUsd: 0, supported: true, details: "none" };
	const cached = loadCachedPrices();
	const ec2Table = cached ? { ...EC2_HOURLY_USD, ...cached.ec2HourlyUsd } : EC2_HOURLY_USD;
	const rdsTable = cached ? { ...RDS_HOURLY_USD, ...cached.rdsHourlyUsd } : RDS_HOURLY_USD;

	switch (type) {
		case "aws_instance": {
			const itype = str(attrs.instance_type, "t3.micro");
			const hr = ec2Table[itype] ?? 0.05;
			const rootVol = Array.isArray(attrs.root_block_device) ? (attrs.root_block_device[0] as Record<string, unknown> | undefined) : undefined;
			const gb = num(rootVol?.volume_size, 8);
			const volType = str(rootVol?.volume_type, "gp3");
			const storage = gb * (EBS_GB_MONTHLY_USD[volType] ?? 0.08);
			const monthlyUsd = hr * HOURS_PER_MONTH + storage;
			return { monthlyUsd, supported: true, details: `${itype} + ${gb}GB ${volType}` };
		}

		case "aws_db_instance": {
			const cls = str(attrs.instance_class, "db.t3.micro");
			const multiAz = Boolean(attrs.multi_az);
			const hr = (rdsTable[cls] ?? 0.068) * (multiAz ? 2 : 1);
			const gb = num(attrs.allocated_storage, 20);
			const storage = gb * 0.115 * (multiAz ? 2 : 1);
			const monthlyUsd = hr * HOURS_PER_MONTH + storage;
			return { monthlyUsd, supported: true, details: `${cls}${multiAz ? " Multi-AZ" : ""} + ${gb}GB` };
		}

		case "aws_nat_gateway": {
			// $0.045/hr base + assumed 100GB/mo data processing ($0.045/GB)
			const gb = num(attrs.estimated_monthly_gb, 100);
			const monthlyUsd = 0.045 * HOURS_PER_MONTH + gb * 0.045;
			return { monthlyUsd, supported: true, details: `NAT Gateway (~${gb}GB/mo)` };
		}

		case "aws_lb":
		case "aws_alb": {
			const lbType = str(attrs.load_balancer_type, "application");
			// Base $0.0225/hr + ~1 LCU ($0.008/hr)
			const monthlyUsd = (0.0225 + 0.008) * HOURS_PER_MONTH;
			return { monthlyUsd, supported: true, details: `${lbType.toUpperCase()} Load Balancer` };
		}

		case "aws_ebs_volume": {
			const gb = num(attrs.size, 20);
			const vtype = str(attrs.type, "gp3");
			const monthlyUsd = gb * (EBS_GB_MONTHLY_USD[vtype] ?? 0.08);
			return { monthlyUsd, supported: true, details: `${gb}GB ${vtype} EBS` };
		}

		case "aws_s3_bucket": {
			const gb = num(attrs.estimated_storage_gb, 50);
			const monthlyUsd = gb * 0.023;
			return { monthlyUsd, supported: true, details: `S3 Standard (~${gb}GB est.)` };
		}

		case "aws_dynamodb_table": {
			const gb = num(attrs.estimated_storage_gb, 10);
			const monthlyUsd = gb * 0.25 + 2.5;
			return { monthlyUsd, supported: true, details: `DynamoDB (~${gb}GB + reqs)` };
		}

		case "aws_secretsmanager_secret": {
			return { monthlyUsd: 0.4, supported: true, details: "Secrets Manager ($0.40/mo)" };
		}

		case "duplocloud_aws_load_balancer": {
			const monthlyUsd = (0.0225 + 0.008) * HOURS_PER_MONTH;
			return { monthlyUsd, supported: true, details: "Duplo AWS ALB" };
		}

		case "duplocloud_aws_efs_file_system": {
			const gb = num(attrs.estimated_storage_gb, 100);
			return { monthlyUsd: gb * 0.3, supported: true, details: `EFS Standard (~${gb}GB est.)` };
		}

		case "duplocloud_asg_profile": {
			const cap = str(attrs.capacity, "t3.medium");
			const cnt = num(attrs.desired_capacity, num(attrs.min_instance_count, 2));
			const hr = ec2Table[cap] ?? 0.0416;
			return { monthlyUsd: cnt * hr * HOURS_PER_MONTH, supported: true, details: `ASG ${cnt}x ${cap}` };
		}

		case "duplocloud_rds_instance": {
			const cls = str(attrs.size, "db.t4g.medium");
			const multiAz = Boolean(attrs.multi_az);
			const hr = (rdsTable[cls] ?? 0.065) * (multiAz ? 2 : 1);
			const gb = num(attrs.allocated_storage, 50);
			return { monthlyUsd: hr * HOURS_PER_MONTH + gb * 0.115 * (multiAz ? 2 : 1), supported: true, details: `Duplo RDS ${cls}${multiAz ? " Multi-AZ" : ""}` };
		}

		case "aws_lambda_function": {
			const memMb = num(attrs.memory_size, 128);
			const inv = num(attrs.estimated_monthly_invocations, 1_000_000);
			const durMs = num(attrs.estimated_duration_ms, 200);
			const gbSec = (memMb / 1024) * (durMs / 1000) * inv;
			const monthlyUsd = (inv / 1_000_000) * 0.2 + gbSec * 0.0000166667;
			return { monthlyUsd, supported: true, details: `Lambda ${memMb}MB (~${(inv / 1e6).toFixed(1)}M req)` };
		}

		case "k8s_workload": {
			// AWS EKS Fargate us-east-1 rates: $0.04048/vCPU-hr + $0.004445/GB-hr
			const reps = num(attrs.replicas, 1);
			const cpu = num(attrs.cpu_cores, 0.25);
			const mem = num(attrs.memory_gib, 0.5);
			const perPodHr = cpu * 0.04048 + mem * 0.004445;
			const monthlyUsd = reps * perPodHr * HOURS_PER_MONTH;
			return {
				monthlyUsd,
				supported: true,
				details: `${reps}x (${cpu} vCPU, ${mem}GiB)`,
			};
		}

		default:
			return { monthlyUsd: 0, supported: false, details: `unsupported (${type})` };
	}
}
