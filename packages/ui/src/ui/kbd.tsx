import type { ComponentProps } from "react";
import type { ShortcutChips } from "../lib/shortcut-format";
import { cn } from "../lib/utils";

/** A quiet key chip. It takes the text color of its surface, so it reads
 *  on a plain row, a highlighted row, a tooltip, and a filled button. */
function Kbd({ className, ...props }: ComponentProps<"kbd">) {
	return (
		<kbd
			data-slot="kbd"
			className={cn(
				"pointer-events-none inline-flex h-4.5 min-w-4.5 items-center justify-center gap-0.5 rounded-sm border border-current/25 px-1 font-sans text-xs text-current/70 select-none",
				"no-keyboard:hidden",
				className,
			)}
			{...props}
		/>
	);
}

interface KbdSequenceProps {
	/**
	 * Per-step chip array. One entry renders as a bare `<Kbd>`; multiple
	 * entries render side by side as chord steps, as in Linear (`G` `H`).
	 * Empty array renders nothing.
	 */
	chips: ShortcutChips;
	/**
	 * Applied to the outermost element AND to each `<Kbd>` chip — so
	 * layout classes (e.g. `ml-auto`) reach the wrapper regardless of
	 * chord length. Duplication is intentional: single-chip mode has no
	 * wrapper, so the same prop has to serve both roles uniformly.
	 */
	className?: string;
}

/**
 * Single rendering entry point for keyboard shortcut display. Covers
 * single keys, modifier combos (`⌘K`, `Ctrl+K`), and chord sequences
 * (`G` `L`) without the caller branching on shape.
 */
function KbdSequence({ chips, className }: KbdSequenceProps) {
	if (chips.length === 0) return null;
	if (chips.length === 1) return <Kbd className={className}>{chips[0]}</Kbd>;
	return (
		<span
			data-slot="kbd-sequence"
			className={cn("inline-flex items-center gap-0.5", className)}
		>
			{chips.map((chip, i) => (
				// oxlint-disable-next-line react/no-array-index-key -- a sequence can repeat a chip and never reorders
				<Kbd key={i} className={className}>
					{chip}
				</Kbd>
			))}
		</span>
	);
}

export { Kbd, KbdSequence, type KbdSequenceProps };
