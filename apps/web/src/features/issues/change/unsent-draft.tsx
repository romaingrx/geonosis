import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { ProseValue } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";
import type { Draft } from "./use-drafts";

/** What a person typed for a question that does not wait any more. */
export function UnsentDraft({ draft: { question, reason } }: { draft: Draft }) {
	return (
		<div className="flex flex-col gap-1">
			<Text as="p">
				<Trans>
					“{question}” was answered or changed while you wrote. This page shows
					what is saved now. You wrote:
				</Trans>
			</Text>
			<ProseValue
				text={reason}
				className={textVariants({ tone: "muted", leading: "prose" })}
			/>
		</div>
	);
}
