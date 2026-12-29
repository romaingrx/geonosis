import { ActivityEvent, ActivityFold } from "@geonosis/ui/components/activity";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { AuthorName } from "./author-name";
import type { EventOf, RunKind, RunStep } from "./lines/line";
import { runAsked } from "./lines/run-asked";
import { runEnded } from "./lines/run-ended";
import { runRenewed } from "./lines/run-renewed";
import { runStarted } from "./lines/run-started";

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
}

/** A step of a run, which opens on the steps before it. */
export function RunLine<Kind extends RunKind>({
	event: { change, at, by },
	earlier,
}: RunLineProps<Kind>) {
	const { stage, Sentence }: RunStep<Kind> = STEPS[change.kind];
	const bullet = <StatusGlyph stage={stage(change)} decorative />;
	const sentence = (
		<Sentence author={<AuthorName author={by} />} change={change} />
	);
	if (earlier.length === 0) {
		return (
			<ActivityEvent bullet={bullet} time={at}>
				{sentence}
			</ActivityEvent>
		);
	}
	return (
		<ActivityFold bullet={bullet} time={at} summary={sentence}>
			{earlier.map((step) => (
				<RunLine key={step.id} event={step} earlier={[]} />
			))}
		</ActivityFold>
	);
}
