import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

export interface SegmentedControlOption<T extends string> {
	value: T;
	label: ReactNode;
	/** Defaults to a string version of `label` if it's text. */
	ariaLabel?: string;
	tone?: "warning";
}

export interface SegmentedControlProps<T extends string> {
	/** ``null`` selects no segment — used when external state has
	 *  drifted out of any preset (e.g. user-customised layout). */
	value: T | null;
	options: ReadonlyArray<SegmentedControlOption<T>>;
	onChange?: (value: T) => void;
	"aria-label": string;
	size?: "sm" | "md";
	/** Render read-only: segments are non-interactive and dimmed. */
	disabled?: boolean;
	className?: string;
}

const SIZE_CLASSES = {
	sm: cn(textVariants({ size: "caption" }), "h-7"),
	md: cn(textVariants(), "h-8"),
} as const;

const SEGMENT_BASE = cn(
	textVariants({ size: "inherit", weight: "medium" }),
	"inline-flex h-[calc(100%-2px)] cursor-pointer items-center justify-center gap-1 rounded-sm px-2.5 whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-sm",
);

const SEGMENT_TONE_CLASSES = {
	warning: "data-pressed:bg-warning-tint data-pressed:text-warning",
} as const;

/**
 * A toggle group, not a radio group: a radio group selects on each arrow
 * key, and the callers save on every change. Here the arrow keys only move
 * the focus, and Space or Enter selects.
 */
export function SegmentedControl<T extends string>({
	value,
	options,
	onChange,
	"aria-label": ariaLabel,
	size = "sm",
	disabled,
	className,
}: SegmentedControlProps<T>) {
	return (
		<ToggleGroup<T>
			value={value === null ? [] : [value]}
			onValueChange={([next]) => {
				if (next !== undefined) onChange?.(next);
			}}
			aria-label={ariaLabel}
			disabled={disabled}
			data-slot="segmented-control"
			className={cn(
				"inline-flex items-center gap-0.5 rounded-md bg-muted p-0.5",
				"data-disabled:pointer-events-none data-disabled:opacity-50",
				SIZE_CLASSES[size],
				className,
			)}
		>
			{options.map((option) => (
				<Toggle
					key={option.value}
					value={option.value}
					aria-label={option.ariaLabel}
					className={cn(
						SEGMENT_BASE,
						option.tone && SEGMENT_TONE_CLASSES[option.tone],
					)}
				>
					{option.label}
				</Toggle>
			))}
		</ToggleGroup>
	);
}
