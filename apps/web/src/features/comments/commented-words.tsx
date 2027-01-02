import {
	type CommentTarget,
	type DocumentText,
	type RunSource,
	partKey,
} from "@geonosis/logic/comments";
import { AnnotatedMarkdown } from "@geonosis/ui/components/markdown";
import {
	AnnotatedProse,
	type HiddenNote,
	Quotable,
	type TextNote,
	type TextQuote,
} from "@geonosis/ui/components/text-notes";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { CommentThreads } from "./comment-threads";
import { CommentTool } from "./comment-tool";
import { type HiddenThread, HiddenThreads } from "./hidden-threads";
import { PartComments } from "./part-comments";
import { countMessages, ThreadMarker } from "./thread-marker";
import type { Comments, ThreadPlace } from "./use-comments";
import { useOpenedThread } from "./use-opened-thread";
import { unsentIn, type WordThread, wordThreads } from "./word-threads";

interface CommentedWordsProps {
	comments: Comments;
	source: RunSource | DocumentText;
	/** What a comment on these words is about. Null while they take none. */
	target: ((quote: TextQuote) => CommentTarget) | null;
	text: string;
	isMarkdown: boolean;
	place: ThreadPlace;
	/** Says in which version the words of a comment were, when they are gone. */
	renderLost?: (version: number) => ReactNode;
}

/** A text, where a person can comment on the words that they select. */
export function CommentedWords({
	comments,
	source,
	target,
	text,
	isMarkdown,
	place,
	renderLost,
}: CommentedWordsProps) {
	const { t } = useLingui();
	const threads = wordThreads(comments, source);
	const { region, windowRef, opened, change, write, leave, reopen } =
		useOpenedThread(comments, threads);

	/** `window` is the key of the window that it stands in, if any. */
	const contentOf = (
		{ about, comments: shown, isResolved }: WordThread,
		window: string | null,
	) =>
		isResolved ? (
			<CommentThreads
				comments={comments}
				shown={shown}
				place={place}
				onResolved={() => leave(window)}
				onReopened={() => reopen(partKey(about))}
			/>
		) : (
			<PartComments
				comments={comments}
				about={about}
				shown={shown}
				place={place}
				isBare={window !== null}
				onDone={() => leave(window)}
			/>
		);
	const noteOf = (thread: WordThread): TextNote => {
		const { key, about, comments: shown, isResolved } = thread;
		const words = about.quote.exact;
		const count = countMessages(shown);
		return {
			key,
			quote: about.quote,
			beside: isResolved
				? null
				: {
						label:
							count === 0
								? t`Your comment on “${words}”`
								: plural(count, {
										one: `# comment on “${words}”`,
										other: `# comments on “${words}”`,
									}),
						marker: (
							<ThreadMarker
								comments={shown}
								isWriting={unsentIn(comments, thread).some(
									(one) => one.text !== null,
								)}
							/>
						),
						content: (
							<div ref={key === opened ? windowRef : null} className="contents">
								{contentOf(thread, key)}
							</div>
						),
					},
		};
	};
	const hide = (notes: ReadonlyArray<HiddenNote>): HiddenThread[] =>
		notes.flatMap(({ key, isLost }) => {
			const thread = threads.find((one) => one.key === key);
			if (!thread) return [];
			const { source: read } = thread.about;
			return [
				{
					...thread,
					whenLost:
						isLost && read.kind === "document"
							? renderLost?.(read.version)
							: null,
					content: contentOf(thread, null),
					isWriting: unsentIn(comments, thread).length > 0,
				},
			];
		});

	const Text = isMarkdown ? AnnotatedMarkdown : AnnotatedProse;
	return (
		<Quotable
			label={t`Selected words`}
			renderTools={
				target &&
				((quote, clear) => (
					<CommentTool
						onComment={() => {
							clear();
							write(target(quote), quote.exact);
						}}
					/>
				))
			}
		>
			<Text
				source={text}
				region={region}
				notes={threads.map((thread) => noteOf(thread))}
				opened={opened}
				onOpenedChange={change}
				renderHidden={(notes) => <HiddenThreads threads={hide(notes)} />}
			/>
		</Quotable>
	);
}
