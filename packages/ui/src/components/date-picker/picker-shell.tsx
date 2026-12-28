import { type ComponentProps, type ReactNode, useId, useState } from "react";
import type { IconLike } from "../../icons";
import { type Tone, toneIconClass, toneTextClass } from "../../lib/tone";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import {
	PopoverSheet,
	PopoverSheetContent,
	PopoverSheetTrigger,
} from "../popover-sheet";

export type PickerTriggerProps = Omit<
	ComponentProps<typeof Button>,
	"value" | "onChange" | "children" | "render"
>;

interface PickerShellProps extends PickerTriggerProps {
	icon: IconLike;
	/** The trigger text, or `null` to show the placeholder. */
	label: string | null;
	tone: Tone;
	placeholder: ReactNode;
	/** The heading of the phone sheet. */
	sheetTitle: string;
	/** Opens the picker when it mounts. */
	defaultOpen?: boolean;
	children: (close: () => void) => ReactNode;
}

/** The trigger and the popover, or the sheet on a phone, of a picker. */
export function PickerShell({
	icon: Icon,
	label,
	tone,
	placeholder,
	sheetTitle,
	defaultOpen = false,
	className,
	children,
	...trigger
}: PickerShellProps) {
	const [open, setOpen] = useState(defaultOpen);
	const textId = useId();
	const labelledBy = trigger["aria-labelledby"];
	return (
		<PopoverSheet open={open} onOpenChange={setOpen}>
			<PopoverSheetTrigger
				render={
					<Button
						type="button"
						variant="outline"
						className={cn(
							"w-full justify-start",
							textVariants({ size: "inherit", weight: "normal" }),
							label === null && "text-muted-foreground",
							className,
						)}
						{...trigger}
						// The name of a labelled trigger must also hold the text that it shows (WCAG 2.5.3).
						aria-labelledby={
							labelledBy === undefined ? undefined : `${labelledBy} ${textId}`
						}
					/>
				}
			>
				<Icon className={toneIconClass(tone)} />
				{label === null ? (
					<span id={textId}>{placeholder}</span>
				) : (
					<span id={textId} className={cn("truncate", toneTextClass(tone))}>
						{label}
					</span>
				)}
			</PopoverSheetTrigger>
			<PopoverSheetContent
				title={sheetTitle}
				className="w-64 p-0"
				align="start"
			>
				{children(() => setOpen(false))}
			</PopoverSheetContent>
		</PopoverSheet>
	);
}
