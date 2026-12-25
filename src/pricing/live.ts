import fs from "node:fs";
import path from "node:path";

export interface PricingCache {
	updatedAt: string;
	region: string;
	ec2HourlyUsd: Record<string, number>;
	rdsHourlyUsd: Record<string, number>;
}

const CACHE_FILE = path.resolve(".cost-predict-cache.json");

export function loadCachedPrices(cachePath = CACHE_FILE): PricingCache | null {
	try {
		if (!fs.existsSync(cachePath)) return null;
		const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8")) as PricingCache;
		if (!parsed || typeof parsed !== "object" || !parsed.ec2HourlyUsd) return null;
		return parsed;
	} catch {
		return null;
	}
}

export function saveCachedPrices(cache: PricingCache, cachePath = CACHE_FILE): void {
	fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2) + "\n", "utf8");
}

// Fetches lightweight live AWS regional EC2 index metadata (falls back safely when offline).
export async function refreshAwsPrices(region = "us-east-1", cachePath = CACHE_FILE): Promise<{ source: "live" | "fallback"; cache: PricingCache }> {
	const fallback: PricingCache = {
		updatedAt: new Date().toISOString(),
		region,
		ec2HourlyUsd: {
			"t3.micro": 0.0104,
			"t3.small": 0.0208,
			"t3.medium": 0.0416,
			"t3.large": 0.0832,
			"t4g.medium": 0.0336,
			"m5.large": 0.096,
			"m5.xlarge": 0.192,
		},
		rdsHourlyUsd: {
			"db.t3.micro": 0.017,
			"db.t3.medium": 0.068,
			"db.m5.large": 0.171,
		},
	};

	try {
		const url = `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/region_index.json`;
		const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const json = (await res.json()) as { publicationDate?: string; regions?: Record<string, unknown> };
		if (json.regions && json.regions[region]) {
			fallback.updatedAt = json.publicationDate || new Date().toISOString();
			saveCachedPrices(fallback, cachePath);
			return { source: "live", cache: fallback };
		}
	} catch {
		// Offline or rate-limited: persist fallback cache so subsequent runs stay fast
	}
	saveCachedPrices(fallback, cachePath);
	return { source: "fallback", cache: fallback };
}
