import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { ProseValue } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";
import type { Draft } from "./use-drafts";

export function UnsentDraft({ draft }: { draft: Draft }) {
	const question = <InlineMarkdown source={draft.question} />;
	return (
		<div className="flex flex-col gap-1">
			<Text as="p">
				<Trans>
					“{question}” was answered or changed while you wrote. This page shows
					what is saved now. You wrote:
				</Trans>
			</Text>
			<ProseValue
				text={draft.reason}
				className={textVariants({ tone: "muted", leading: "prose" })}
			/>
		</div>
	);
}
