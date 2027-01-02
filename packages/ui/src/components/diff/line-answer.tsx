import { type ReactNode, useRef } from "react";
import { useMountEffect } from "../../hooks/use-mount-effect";

interface LineAnswerProps {
	/** The name of the line. */
	label: string;
	/** Called once it is on the page, for who moves the focus. */
	onShown: (answer: HTMLElement | null) => void;
	children: ReactNode;
}

/** What a person asked about a line, under that line. */
export function LineAnswer({ label, onShown, children }: LineAnswerProps) {
	const answer = useRef<HTMLElement>(null);
	useMountEffect(() => onShown(answer.current));
	return (
		<section
			ref={answer}
			tabIndex={-1}
			aria-label={label}
			aria-live="polite"
			className="border-y bg-well px-4 py-3 font-sans outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
		>
			<div
				role="presentation"
				onClick={({ target }) => {
					// The button can go away once it is pressed, and the focus with it.
					if (target instanceof Element && target.closest("button")) {
						answer.current?.focus({ preventScroll: true });
					}
				}}
			>
				{children}
			</div>
		</section>
	);
}
