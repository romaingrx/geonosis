import { isAtWork, type Run } from "@geonosis/logic/issues";
import {
	ActivityDetailRow,
	ActivityDisclosure,
	ActivityEvent,
} from "@geonosis/ui/components/activity";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Time } from "@geonosis/ui/components/timezone";
import type { IssueComments } from "../../comments/embeds";
import { RunNow } from "../conversation/run-now";
import { isReadable } from "../conversation/use-run-conversation";
import { AuthorName } from "./author-name";
import type { EventOf, RunKind, RunStep } from "./lines/line";
import { runAsked } from "./lines/run-asked";
import { runEnded } from "./lines/run-ended";
import { runRenewed } from "./lines/run-renewed";
import { runStarted } from "./lines/run-started";
import { hasDetails, RunDetails } from "./run-details";

const STEPS: { readonly [Kind in RunKind]: RunStep<Kind> } = {
	run_asked: runAsked,
	run_started: runStarted,
	run_renewed: runRenewed,
	run_ended: runEnded,
};

interface RunLineProps<Kind extends RunKind> {
	event: EventOf<Kind>;
	/** The steps of the same run before it, from new to old. */
	earlier: ReadonlyArray<EventOf<RunKind>>;
	/** Undefined until the runs are loaded. */
	run: Run | undefined;
	/** Undefined where nobody can comment. */
	comments: IssueComments | undefined;
	onRead: () => void;
}

/** The newest step of a run, which opens on what the run said and on the steps before it. */
export function RunLine<Kind extends RunKind>({
	event,
	earlier,
	run,
	comments,
	onRead,
}: RunLineProps<Kind>) {
	const { change, at } = event;
	const { stage }: RunStep<Kind> = STEPS[change.kind];
	const bullet = <StatusGlyph stage={stage(change)} decorative />;
	const sentence = <StepSentence event={event} />;
	const details =
		run && hasDetails(run) ? (
			<RunDetails run={run} comments={comments} />
		) : null;
	const now =
		run && isAtWork(run) && isReadable(run) ? <RunNow run={run} /> : null;
	if (earlier.length === 0 && details === null) {
		return (
			<ActivityEvent bullet={bullet} time={at} now={now}>
				{sentence}
			</ActivityEvent>
		);
	}
	return (
		<ActivityDisclosure
			bullet={bullet}
			time={at}
			summary={sentence}
			now={now}
			onOpenChange={(isOpen) => {
				if (isOpen) onRead();
			}}
		>
			{details}
			{earlier.map((step) => (
				<ActivityDetailRow
					key={step.id}
					meta={<Time date={step.at} format="compact" />}
				>
					<StepSentence event={step} />
				</ActivityDetailRow>
			))}
		</ActivityDisclosure>
	);
}

function StepSentence<Kind extends RunKind>({
	event: { change, by },
}: {
	event: EventOf<Kind>;
}) {
	const { Sentence }: RunStep<Kind> = STEPS[change.kind];
	return <Sentence author={<AuthorName author={by} />} change={change} />;
}
