import {
	currentStep,
	type PlacedTurn,
	type Step as StepData,
} from "@geonosis/logic/conversations";
import {
	Answer,
	Message,
	Now,
	Work,
} from "@geonosis/ui/components/conversation";
import {
	inlineMarkdownText,
	MarkdownView,
} from "@geonosis/ui/components/markdown";
import { ProseValue } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";
import { ActLine } from "./act-line";
import { MessageView } from "./message-view";
import { StepView } from "./step-view";
import { WorkSummary } from "./work-summary";

interface TurnViewProps extends PlacedTurn {
	run: string;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/** A message, the work that it started, and what the agent said at the end. */
export function TurnView({
	run,
	turn,
	message,
	isOpen,
	onOpenChange,
}: TurnViewProps) {
	const { steps, answer, endedAt } = turn;
	return (
		<>
			{message ? (
				<MessageView message={message} run={run} />
			) : turn.message === undefined ? null : (
				<Message author={<Trans>To the agent</Trans>}>
					<ProseValue text={turn.message} />
				</Message>
			)}
			{steps.length === 0 ? null : (
				<Work
					summary={<WorkSummary turn={turn} />}
					open={isOpen}
					onOpenChange={onOpenChange}
				>
					{steps.map((step) => (
						<StepView key={step.id} step={step} />
					))}
				</Work>
			)}
			{endedAt === undefined ? (
				<Now>
					<NowLine steps={steps} />
				</Now>
			) : null}
			{answer ? (
				<Answer>
					<MarkdownView source={answer.text} />
				</Answer>
			) : null}
		</>
	);
}

/** What the agent does now. Between two tools it thinks. */
export function NowLine({ steps }: { steps: ReadonlyArray<StepData> }) {
	const step = currentStep(steps);
	if (step?.kind === "tool" && step.state === "running")
		return <ActLine act={step.act} isRunning />;
	if (step?.kind === "said")
		return (
			<span className="min-w-0 truncate">{inlineMarkdownText(step.text)}</span>
		);
	return <Trans>Thinking</Trans>;
}
