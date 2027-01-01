import type { Decision } from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { ProseValue } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";
import { type Draft, useDrafts } from "./drafts";

interface UnsentDraftsProps {
	issue: number;
	decisions: ReadonlyArray<Decision>;
	className?: string;
}

/** What a person wrote for questions that do not wait any more. */
export function UnsentDrafts({
	issue,
	decisions,
	className,
}: UnsentDraftsProps) {
	const { drafts, drop } = useDrafts(issue);
	const unsent = drafts.filter(
		(draft) =>
			!decisions.some(
				({ id, state }) => id === draft.id && state.kind === "open",
			),
	);
	return (
		<output className={cn("flex flex-col gap-3 empty:hidden", className)}>
			{unsent.map((draft) => (
				<UnsentDraft
					key={draft.id}
					draft={draft}
					onDrop={() => drop(draft.id)}
				/>
			))}
		</output>
	);
}

interface UnsentDraftProps {
	draft: Draft;
	onDrop: () => void;
}

function UnsentDraft({ draft, onDrop }: UnsentDraftProps) {
	const question = <InlineMarkdown source={draft.question} />;
	return (
		<div className="flex flex-col gap-1">
			<Text as="p">
				<Trans>
					“{question}” was answered or changed meanwhile. This page shows what
					is saved now.
				</Trans>{" "}
				{draft.reason === null ? null : <Trans>You wrote:</Trans>}
			</Text>
			{draft.reason === null ? null : (
				<ProseValue
					text={draft.reason}
					className={textVariants({ tone: "muted", leading: "prose" })}
				/>
			)}
			<Button
				variant="outline"
				size="sm"
				className="mt-1 w-fit"
				onClick={onDrop}
			>
				<Trans>Dismiss</Trans>
			</Button>
		</div>
	);
}
