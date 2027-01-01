import type { Comment, CommentPart } from "@geonosis/logic/issues";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Section } from "@geonosis/ui/patterns/section";
import { ProseValue } from "@geonosis/ui/value";
import { Trans, useLingui } from "@lingui/react/macro";
import { CommentList } from "./comment-list";
import { partKey } from "./part-key";
import { PartWords } from "./part-words";
import type { Comments } from "./use-comments";

interface OtherCommentsProps {
	comments: Comments;
	/** The parts that have a row on the page. */
	shown: ReadonlyArray<CommentPart>;
	/** The parts that the issue has now. */
	current: ReadonlyArray<CommentPart>;
}

/** The comments, and the unsent ones, on parts without a row. */
export function OtherComments({
	comments,
	shown,
	current,
}: OtherCommentsProps) {
	const { t } = useLingui();
	const shownKeys = new Set(shown.map((part) => partKey(part)));
	const currentKeys = new Set(current.map((part) => partKey(part)));
	const others = comments.open.filter(
		({ about }) => !shownKeys.has(partKey(about)),
	);
	const isCurrent = ({ about }: Comment) => currentKeys.has(partKey(about));
	const unsent = comments.drafts.filter(
		({ about }) => !shownKeys.has(partKey(about)),
	);
	return (
		<>
			<PartSection
				title={t`Comments on the goal`}
				comments={comments}
				shown={others.filter((one) => isCurrent(one))}
			/>
			<PartSection
				title={t`Comments on an earlier version`}
				comments={comments}
				shown={others.filter((one) => !isCurrent(one))}
			/>
			{comments.drafts.length === 0 ? null : (
				<output className="flex flex-col gap-3 empty:hidden">
					{unsent.map(({ about, name, text }) =>
						text === null ? null : (
							<div key={partKey(about)} className="flex flex-col gap-1">
								<Text as="p">
									<Trans>
										“{name}” changed while you wrote a comment on it. You wrote:
									</Trans>
								</Text>
								<ProseValue
									text={text}
									className={textVariants({ tone: "muted", leading: "prose" })}
								/>
							</div>
						),
					)}
				</output>
			)}
		</>
	);
}

function PartSection({
	title,
	comments,
	shown,
}: {
	title: string;
	comments: Comments;
	shown: ReadonlyArray<Comment>;
}) {
	if (shown.length === 0) return null;
	return (
		<Section title={title}>
			<ul aria-label={title} className="flex flex-col gap-3">
				{shown.map((comment) => (
					<li key={comment.id} className="group/fact">
						<div className="text-muted-foreground">
							<PartWords comment={comment} />
						</div>
						<CommentList comments={comments} shown={[comment]} />
					</li>
				))}
			</ul>
		</Section>
	);
}
