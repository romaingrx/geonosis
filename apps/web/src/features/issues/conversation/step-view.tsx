import type {
	Step as StepData,
	Tool,
	Words,
} from "@geonosis/logic/conversations";
import { CodeBlock } from "@geonosis/ui/components/code";
import { Step, StepWords } from "@geonosis/ui/components/conversation";
import { MarkdownView } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Plural, Trans } from "@lingui/react/macro";
import { ActLine } from "./act-line";

/** A long result scrolls in its own box. */
const LONG_TEXT = "max-h-80 overflow-y-auto";

export function StepView({ step }: { step: StepData }) {
	if (step.kind === "tool") return <ToolStep tool={step} />;
	if (step.kind === "said")
		return (
			<StepWords>
				<MarkdownView
					source={step.text}
					className={textVariants({ tone: "muted" })}
				/>
			</StepWords>
		);
	return <NoteStep words={step} />;
}

function NoteStep({ words: { kind, text } }: { words: Words }) {
	return (
		<Step line={<NoteName kind={kind} />}>
			<CodeBlock code={text} className={LONG_TEXT} />
		</Step>
	);
}

function NoteName({ kind }: Pick<Words, "kind">) {
	switch (kind) {
		case "said":
			return <Trans>Said</Trans>;
		case "thought":
			return <Trans>Thought</Trans>;
		case "told":
			return <Trans>Got instructions</Trans>;
		case "shortened":
			return <Trans>Shortened the conversation</Trans>;
		case "unknown":
			return <Trans>Did something that Geonosis does not know</Trans>;
		default:
			return kind satisfies never;
	}
}

function ToolStep({ tool }: { tool: Tool }) {
	const { act, state, input, output, otherParts } = tool;
	return (
		<Step
			line={<ActLine act={act} isRunning={state === "running"} />}
			problem={
				state === "failed" ? (
					<Trans>failed</Trans>
				) : state === "stopped" ? (
					<Trans>stopped</Trans>
				) : undefined
			}
		>
			{input === "" ? null : (
				<CodeBlock
					code={input}
					language={act.kind === "ran" ? "bash" : undefined}
					className={LONG_TEXT}
				/>
			)}
			{output === "" ? null : <CodeBlock code={output} className={LONG_TEXT} />}
			{otherParts === 0 ? null : (
				<Text as="p" size="caption" tone="muted">
					<Plural
						value={otherParts}
						one="# part of the result is not text."
						other="# parts of the result are not text."
					/>
				</Text>
			)}
		</Step>
	);
}
