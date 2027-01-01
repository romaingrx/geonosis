import type { ChangeDetails } from "@geonosis/logic/issues";
import {
	InlineMarkdown,
	inlineMarkdownText,
} from "@geonosis/ui/components/markdown";
import { StatusGlyph } from "@geonosis/ui/components/status";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../../components/fact-list";
import { CommentedPart } from "../comments/commented-part";
import { partKey } from "../comments/part-key";
import type { Comments } from "../comments/use-comments";

/** What the issue makes true, and whether the newest commits prove it. */
interface CoverListProps extends Pick<ChangeDetails, "covers"> {
	comments: Comments;
}

export function CoverList({ covers, comments }: CoverListProps) {
	const { t } = useLingui();
	const title = t`What must be true`;
	if (covers.length === 0) return <Section title={title} empty />;
	return (
		<Section title={title}>
			<FactList label={title}>
				{covers.map(({ covered, text, check, is_proven: isProven }) => {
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
										<StatusGlyph
											stage={isProven ? "done" : "pending"}
											decorative
										/>
									}
									detail={
										check === null ? null : <InlineMarkdown source={check} />
									}
									meta={isProven ? t`Proven` : t`Not proven`}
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
