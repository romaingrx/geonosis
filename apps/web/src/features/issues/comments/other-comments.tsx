import {
	type Comment,
	type CommentPart,
	partKey,
} from "@geonosis/logic/comments";
import type { Goal } from "@geonosis/logic/goals";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Section } from "@geonosis/ui/patterns/section";
import { ProseValue } from "@geonosis/ui/value";
import { Trans, useLingui } from "@lingui/react/macro";
import { useRef } from "react";
import {
	type CommentDraft,
	CommentForm,
	CommentThreads,
	FoldButton,
	type IssueComments,
	useFold,
} from "../../comments/embeds";
import { EarlierGoalWords } from "./earlier-goal-words";
import { PartWords } from "./part-words";

interface OtherCommentsProps {
	goal: Goal | null;
	comments: IssueComments;
	/** Whether the part has a place on the page. */
	isShown: (about: CommentPart) => boolean;
	/** Whether the issue has the part now. */
	isCurrent: (about: CommentPart) => boolean;
}

const isOfRun = (about: CommentPart) =>
	about.kind === "passage" && about.source.kind !== "document";

const isOfQuestion = (about: CommentPart) =>
	about.kind === "passage" && about.source.kind === "question";

/** The comments, and the unsent ones, on parts without a place on the page. */
export function OtherComments({
	goal,
	comments,
	isShown,
	isCurrent,
}: OtherCommentsProps) {
	const { t } = useLingui();
	const unshown = comments.all.filter(({ about }) => !isShown(about));
	const others = unshown.filter(({ about }) => !isOfRun(about));
	const unsent = comments.drafts.filter(({ about }) => !isShown(about));
	return (
		<>
			<PartSection
				title={t`Comments on the goal`}
				goal={goal}
				comments={comments}
				all={others.filter(({ about }) => isCurrent(about))}
				unsent={unsent.filter(
					({ about, text }) =>
						text !== null && !isOfRun(about) && isCurrent(about),
				)}
			/>
			{/* What a run said can be folded, or on a later page. It holds its
			    unsent comments there, and a question that was answered does not. */}
			<PartSection
				title={t`Comments on what runs said`}
				comments={comments}
				all={unshown.filter(({ about }) => isOfRun(about))}
				unsent={unsent.filter(
					({ about, text }) => text !== null && isOfQuestion(about),
				)}
			/>
			<PartSection
				title={t`Comments on an earlier version`}
				comments={comments}
				all={others.filter(({ about }) => !isCurrent(about))}
			/>
			{comments.drafts.length === 0 ? null : (
				<output className="flex flex-col gap-3 empty:hidden">
					{unsent.map((draft) => {
						const { about, name, text } = draft;
						return !text || isCurrent(about) ? null : (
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
						);
					})}
				</output>
			)}
		</>
	);
}

function PartSection({
	title,
	goal = null,
	comments,
	all,
	unsent,
}: {
	title: string;
	goal?: Goal | null;
	comments: IssueComments;
	all: ReadonlyArray<Comment>;
	unsent?: ReadonlyArray<CommentDraft>;
}) {
	const fold = useFold(comments, all);
	const section = useRef<HTMLDivElement>(null);
	if (all.length === 0 && !unsent?.length) return null;
	return (
		<Section title={title}>
			<div ref={section} tabIndex={-1} className="outline-none">
				<ul
					aria-label={title}
					className={cn("flex flex-col gap-3", textVariants())}
				>
					{fold.shown.map((comment) => (
						<li key={comment.id} className="group/fact">
							<div className="text-muted-foreground">
								<PartWords comment={comment} />
								{goal ? (
									<EarlierGoalWords about={comment.about} goal={goal} />
								) : null}
							</div>
							<CommentThreads
								comments={comments}
								shown={[comment]}
								place="change"
								onResolved={() => section.current?.focus()}
							/>
						</li>
					))}
					{unsent?.map((draft) => (
						<li key={partKey(draft.about)}>
							<div className="text-muted-foreground">{draft.name}</div>
							<CommentForm
								comments={comments}
								draft={draft}
								onClose={() => comments.drop(draft.about)}
							/>
						</li>
					))}
				</ul>
				<FoldButton fold={fold} />
			</div>
		</Section>
	);
}
