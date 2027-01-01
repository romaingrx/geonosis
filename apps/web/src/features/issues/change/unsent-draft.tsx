import { Button } from "@geonosis/ui/button";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { ProseValue } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";
import type { Draft } from "./drafts";

interface UnsentDraftProps {
	draft: Draft;
	onDrop: () => void;
}

export function UnsentDraft({ draft, onDrop }: UnsentDraftProps) {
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
