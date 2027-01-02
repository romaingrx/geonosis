import {
	type Comment,
	type CommentPart,
	type PassageSource,
	partKey,
} from "@geonosis/logic/issues";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Section } from "@geonosis/ui/patterns/section";
import { ProseValue } from "@geonosis/ui/value";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { useRef } from "react";
import { CommentForm } from "./comment-form";
import { CommentThreads } from "./comment-threads";
import { FoldButton } from "./fold-button";
import { PartWords } from "./part-words";
import type { CommentDraft, Comments } from "./use-comments";
import { useFold } from "./use-fold";

/** The text that somebody quoted can be folded, or on a later page. */
const SOURCE_TITLES: Readonly<
	Record<PassageSource["kind"], MessageDescriptor>
> = { run: msg`Comments on what runs said` };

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
	const { t, i18n } = useLingui();
	const shownKeys = new Set(shown.map((part) => partKey(part)));
	const currentKeys = new Set(current.map((part) => partKey(part)));
	const unshown = comments.all.filter(
		({ about }) => !shownKeys.has(partKey(about)),
	);
	const others = unshown.filter(({ about }) => about.kind !== "passage");
	const isCurrent = ({ about }: Pick<Comment, "about">) =>
		currentKeys.has(partKey(about));
	const unsent = comments.drafts.filter(
		({ about }) => about.kind !== "passage" && !shownKeys.has(partKey(about)),
	);
	return (
		<>
			<PartSection
				title={t`Comments on the goal`}
				comments={comments}
				all={others.filter((one) => isCurrent(one))}
				unsent={unsent.filter((one) => one.text !== null && isCurrent(one))}
			/>
			{Object.entries(SOURCE_TITLES).map(([source, title]) => (
				<PartSection
					key={source}
					title={i18n._(title)}
					comments={comments}
					all={unshown.filter(
						({ about }) =>
							about.kind === "passage" && about.source.kind === source,
					)}
				/>
			))}
			<PartSection
				title={t`Comments on an earlier version`}
				comments={comments}
				all={others.filter((one) => !isCurrent(one))}
			/>
			{comments.drafts.length === 0 ? null : (
				<output className="flex flex-col gap-3 empty:hidden">
					{unsent.map((draft) => {
						const { about, name, text } = draft;
						return !text || isCurrent(draft) ? null : (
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
	comments,
	all,
	unsent,
}: {
	title: string;
	comments: Comments;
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
