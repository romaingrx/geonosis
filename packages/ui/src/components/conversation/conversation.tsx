import { createContext, type ReactNode, use } from "react";
import { SortDescIcon } from "../../icons";
import { Button } from "../../ui/button";
import { useFollowEnd } from "./use-follow-end";

const StayContext = createContext<() => void>(() => {});

/** Keeps the place of the reader in the conversation around it. */
export const useStay = () => use(StayContext);

interface ConversationProps {
	label: string;
	/** The name of the button that goes to the newest part. */
	newestLabel: ReactNode;
	/** Stays under the text, such as a field to write in. */
	footer?: ReactNode;
	children: ReactNode;
}

/** A conversation that grows at its end. A reader at the end follows it, and one
 *  further up keeps the place. It fills its parent, which has a fixed height. */
export function Conversation({
	label,
	newestLabel,
	footer,
	children,
}: ConversationProps) {
	const { scroller, content, onScroll, isAtEnd, follow, stay } = useFollowEnd();
	return (
		<section
			aria-label={label}
			data-slot="conversation"
			className="flex h-full min-h-0 flex-col"
		>
			<div className="relative min-h-0 flex-1">
				<div
					ref={scroller}
					onScroll={onScroll}
					// A text without a control scrolls with the arrow keys too.
					// oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
					tabIndex={0}
					className="h-full overflow-y-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
				>
					<div ref={content} className="flex flex-col gap-4 p-4">
						<StayContext value={stay}>{children}</StayContext>
					</div>
				</div>
				{isAtEnd ? null : (
					<Button
						variant="outline"
						size="sm"
						onClick={follow}
						className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-background shadow-float"
					>
						<SortDescIcon />
						{newestLabel}
					</Button>
				)}
			</div>
			{footer}
		</section>
	);
}
