import type { Turn } from "@geonosis/logic/conversations";
import { useNowValue } from "@geonosis/ui/components/timezone";
import { formatDuration } from "@geonosis/ui/lib/duration";
import { Plural, Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

const MINUTE_MS = 60_000;

/** How long an agent worked on a turn, and how often it did what. */
export function WorkSummary({ turn }: { turn: Turn }) {
	const { read, changed, ran, used, failed } = turn.tally;
	return (
		<>
			<WorkTime turn={turn} />
			<Count value={read}>
				<Plural value={read} one="read # file" other="read # files" />
			</Count>
			<Count value={changed}>
				<Plural value={changed} one="changed # file" other="changed # files" />
			</Count>
			<Count value={ran}>
				<Plural value={ran} one="ran # command" other="ran # commands" />
			</Count>
			<Count value={used}>
				<Plural value={used} one="used # tool" other="used # tools" />
			</Count>
			<Count value={failed}>
				<span className="text-destructive">
					<Plural value={failed} one="# failed" other="# failed" />
				</span>
			</Count>
		</>
	);
}

/** Says nothing about what never happened. */
function Count({ value, children }: { value: number; children: ReactNode }) {
	return value === 0 ? null : <>, {children}</>;
}

function WorkTime({ turn: { startedAt, endedAt } }: { turn: Turn }) {
	const time = useNowValue((now) => {
		const end = endedAt === undefined ? now.getTime() : Date.parse(endedAt);
		const ms = Math.max(0, end - Date.parse(startedAt));
		return ms < MINUTE_MS && endedAt === undefined
			? null
			: formatDuration(ms, ms < MINUTE_MS ? undefined : "minute");
	});
	if (endedAt !== undefined) return <Trans>Worked for {time}</Trans>;
	return time === null ? (
		<Trans>Working</Trans>
	) : (
		<Trans>Working for {time}</Trans>
	);
}
