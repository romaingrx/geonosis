import { Time } from "@geonosis/ui/components/timezone";
import { Trans } from "@lingui/react/macro";
import { JobName } from "./job-name";
import type { LineProps } from "./line";
import { RunLine } from "./run-line";

export function RunRenewedLine({
	author,
	at,
	change,
	steps,
}: LineProps<"run_renewed">) {
	const job = <JobName job={change.job} />;
	const from = <Moment date={change.from} />;
	const to = <Moment date={change.to} />;
	return (
		<RunLine stage="active" at={at} steps={steps}>
			<Trans>
				{author} moved the end of {job}: {from} → {to}
			</Trans>
		</RunLine>
	);
}

function Moment({ date }: { date: string }) {
	return (
		<strong>
			<Time date={date} format="absolute" showTime tooltip={false} />
		</strong>
	);
}
