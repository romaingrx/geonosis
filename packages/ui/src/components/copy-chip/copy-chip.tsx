import { t } from "@lingui/core/macro";
import { type ComponentProps, useRef, useState } from "react";
import { useUnmountEffect } from "../../hooks/use-unmount-effect";
import { CheckIcon, CopyIcon } from "../../icons";
import { copyToClipboard } from "../../lib/clipboard";
import { toneIconClass } from "../../lib/tone";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { CodeValue } from "../../value/code-value";

export interface CopyChipProps extends Omit<
	ComponentProps<"button">,
	"value" | "children" | "type"
> {
	value: string;
	label?: string;
	successMessage?: string;
	size?: "inline" | "block";
}

/**
 * Inline monospace chip for ID-shaped strings (`RUN-B6CD`, `pi_xxx`).
 * Click anywhere on the chip to copy; the icon flips to a check for 1.2s.
 * The button props pass through, so the chip can be a tooltip trigger.
 */
export function CopyChip({
	value,
	label,
	successMessage,
	size = "inline",
	className,
	onClick,
	...rest
}: CopyChipProps) {
	const [justCopied, setJustCopied] = useState(false);
	const timerRef = useRef<number | null>(null);
	useUnmountEffect(() => {
		if (timerRef.current !== null) window.clearTimeout(timerRef.current);
	});
	const handleCopy = async () => {
		const ok = await copyToClipboard(value, {
			successMessage: successMessage ?? t`Copied.`,
		});
		if (!ok) return;
		setJustCopied(true);
		if (timerRef.current !== null) window.clearTimeout(timerRef.current);
		timerRef.current = window.setTimeout(() => {
			timerRef.current = null;
			setJustCopied(false);
		}, 1200);
	};
	const Icon = justCopied ? CheckIcon : CopyIcon;
	return (
		<button
			{...rest}
			type="button"
			onClick={(event) => {
				onClick?.(event);
				void handleCopy();
			}}
			data-slot="copy-chip"
			data-size={size}
			data-copied={justCopied || undefined}
			aria-label={t`Copy ${label ?? value}`}
			className={cn(
				"group inline-flex max-w-full min-w-0 shrink-0 items-center gap-1.5 rounded-md",
				"text-muted-foreground transition-colors duration-100",
				"hover:bg-muted/60 hover:text-foreground",
				"focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
				size === "inline"
					? cn(textVariants({ size: "caption" }), "px-1.5 py-0.5")
					: cn(textVariants(), "px-2 py-1"),
				className,
			)}
		>
			<CodeValue
				value={label ?? value}
				className={cn("min-w-0 truncate", size === "block" && textVariants())}
			/>
			<Icon
				className={cn(
					"shrink-0 transition-opacity duration-100",
					size === "inline" ? "size-3" : "size-3.5",
					justCopied
						? cn(toneIconClass("success"), "opacity-100")
						: "opacity-50 group-hover:opacity-100",
				)}
			/>
		</button>
	);
}
