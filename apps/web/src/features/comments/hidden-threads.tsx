import { ShowMoreButton } from "@geonosis/ui/components/show-more";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Plural } from "@lingui/react/macro";
import { type ReactNode, useState } from "react";
import type { WordThread } from "./word-threads";

/** A thread without a place in the text. */
export interface HiddenThread extends WordThread {
	/** Says where its words were, when the text lost them. */
	whenLost: ReactNode;
	content: ReactNode;
	/** A person writes in it, so it does not fold away. */
	isWriting: boolean;
}

/** One line under a text for the threads that the text does not show. */
export function HiddenThreads({
	threads,
}: {
	threads: ReadonlyArray<HiddenThread>;
}) {
	const [isUnfolded, setIsUnfolded] = useState(false);
	if (threads.length === 0) return null;
	const resolved = threads.filter((one) => one.isResolved).length;
	const earlier = threads
		.filter((one) => !one.isResolved)
		.reduce((count, { comments }) => count + comments.length, 0);
	const shown = isUnfolded ? threads : threads.filter((one) => one.isWriting);
	return (
		<>
			{earlier + resolved > 0 ? (
				<ShowMoreButton
					expanded={isUnfolded}
					onToggle={() => setIsUnfolded((current) => !current)}
				>
					{earlier > 0 ? (
						<Plural
							value={earlier}
							one="# comment on earlier words"
							other="# comments on earlier words"
						/>
					) : null}
					{earlier > 0 && resolved > 0 ? " · " : null}
					{resolved > 0 ? (
						<Plural
							value={resolved}
							one="# resolved comment"
							other="# resolved comments"
						/>
					) : null}
				</ShowMoreButton>
			) : null}
			{shown.length > 0 ? (
				<ul className="flex flex-col gap-4">
					{shown.map(({ key, about, whenLost, content }) => (
						<li key={key} className={textVariants({ tone: "muted" })}>
							<q className="line-clamp-2">{about.quote.exact}</q>
							{whenLost}
							{content}
						</li>
					))}
				</ul>
			) : null}
		</>
	);
}
