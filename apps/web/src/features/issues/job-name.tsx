import type { Job } from "@geonosis/logic/issues";
import { useLingui } from "@lingui/react/macro";
import { JOBS } from "./run-labels";

export function JobName({ job }: { job: Job }) {
	const { i18n } = useLingui();
	return <strong>{i18n._(JOBS[job])}</strong>;
}
