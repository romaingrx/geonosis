import { partKey } from "@geonosis/logic/comments";
import type { ChangeDetails } from "@geonosis/logic/issues";
import {
	InlineMarkdown,
	inlineMarkdownText,
} from "@geonosis/ui/components/markdown";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Text } from "@geonosis/ui/components/text";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../../components/fact-list";
import { CommentedPart, type IssueComments } from "../../comments/embeds";

/** What the issue makes true, and whether hidden checks proved it for the newest commits. */
interface CoverListProps extends Pick<ChangeDetails, "covers" | "proof_kind"> {
	comments: IssueComments;
}

export function CoverList({
	covers,
	proof_kind: proofKind,
	comments,
}: CoverListProps) {
	const { t } = useLingui();
	const title = t`What must be true`;
	if (covers.length === 0) return <Section title={title} empty />;
	const isChecked = proofKind === "hidden_checks";
	return (
		<Section
			title={title}
			description={
				isChecked
					? undefined
					: t`The reviewer and the checks of the repo judge these.`
			}
		>
			<FactList label={title}>
				{covers.map(({ covered, text, check, is_proven: isProven }, index) => {
					const about = { kind: "cover", cover: covered } as const;
					return (
						<CommentedPart
							key={partKey(about)}
							comments={comments}
							about={about}
							name={inlineMarkdownText(text)}
						>
							{(slots) => (
								<FactRow
									mark={
										isChecked ? (
											<StatusGlyph
												stage={isProven ? "done" : "pending"}
												decorative
											/>
										) : (
											<Text as="span" tone="muted" tabular>
												{index + 1}
											</Text>
										)
									}
									detail={
										check === null ? null : <InlineMarkdown source={check} />
									}
									meta={
										isChecked ? (isProven ? t`Proven` : t`Not proven`) : null
									}
									{...slots}
								>
									<InlineMarkdown source={text} />
								</FactRow>
							)}
						</CommentedPart>
					);
				})}
			</FactList>
		</Section>
	);
}
