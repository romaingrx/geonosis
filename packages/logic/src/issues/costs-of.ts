import type { Job, Run } from "@geonosis/api/types";

interface Cost {
	job: Job;
	microUsd: number;
}

/** What each job cost, in the order of the first runs. A run can hide its cost. */
export function costsOf(runs: ReadonlyArray<Run>): Cost[] {
	const costs = new Map<Job, number>();
	for (const { job, cost_micro_usd: cost } of runs) {
		if (cost !== null) costs.set(job, (costs.get(job) ?? 0) + cost);
	}
	return [...costs].map(([job, microUsd]) => ({ job, microUsd }));
}
