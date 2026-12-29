import type { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { t } from "@lingui/core/macro";
import { type ReactNode, useRef, useState } from "react";
import { CloseIcon, NarrowIcon, WidenIcon } from "../../icons/core";
import type { IconLike } from "../../icons/types";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import {
	Sheet,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "../../ui/sheet";
import { IconButton } from "../icon-button";

interface AppSheetHeading {
	title: ReactNode;
	icon?: IconLike;
	/** Screen-reader announcement. Rendered sr-only by default; set
	 *  `showDescription` to surface it under the title. */
	description?: ReactNode;
	/** Render `description` visibly beneath the title. Forms explain
	 *  themselves; task sheets usually don't need the extra line. */
	showDescription?: boolean;
	/** Inline content rendered to the right of the title, on the same
	 *  row as the close button (filter / view-settings buttons, action
	 *  icons, etc.). For full-width content like a search input, use
	 *  `toolbar` — it spans the header and stays pinned. */
	trailing?: ReactNode;
}

const SIZE_CLASS = {
	default: "sm:max-w-sm",
	wide: "sm:max-w-3xl lg:max-w-4xl xl:max-w-5xl",
} as const;

type AppSheetSize = keyof typeof SIZE_CLASS;

export interface AppSheetProps {
	open: boolean;
	onOpenChange: (
		open: boolean,
		eventDetails: DialogPrimitive.Root.ChangeEventDetails,
	) => void;
	/** Called after the open or the close animation ends. */
	onOpenChangeComplete?: (open: boolean) => void;
	heading: AppSheetHeading;
	/** Width preset. `"default"` (≤384 px) suits forms and detail
	 *  panels; `"wide"` (≤56rem on large viewports) makes room for
	 *  embedded data tables, browse-in-sheet pickers, etc. */
	size?: AppSheetSize;
	/** Full-width band pinned directly under the header row — search
	 *  inputs, filter strips. Stays put while the body scrolls. */
	toolbar?: ReactNode;
	/** Full-width band pinned to the bottom — primary/secondary actions.
	 *  Laid out as a right-aligned row. */
	footer?: ReactNode;
	/** Width escape hatch, appended after the size preset so a
	 *  `sm:max-w-*` here wins via tailwind-merge. Use when a consumer
	 *  owns its own width scale (e.g. the form surfaces). */
	className?: string;
	children?: ReactNode;
	/** Where the focus goes when the sheet closes. By default, it goes
	 *  back to the element that had it before the sheet opened. */
	finalFocus?: DialogPrimitive.Popup.Props["finalFocus"];
	/** Where the focus goes when the sheet opens. `"content"` focuses the
	 *  first control of the toolbar or the body. `"sheet"` focuses the
	 *  sheet itself, so a key such as `Enter` reaches the commands, not a
	 *  control. The sheet is then a tab stop, because Base UI gives the
	 *  focus back only to a tab stop when a dialog over the sheet closes. */
	initialFocus?: "content" | "sheet";
	/** Shows a header control that switches the sheet to the `"wide"`
	 *  size and back. The sheet keeps the width until it unmounts. */
	widenable?: boolean;
}

const TABBABLE =
	'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function firstTabbable(root: HTMLElement | null): HTMLElement | null {
	// oxlint-disable-next-line dom/no-element-search -- the caller gives the content, and the search stays in the element of the sheet.
	const candidates = root?.querySelectorAll<HTMLElement>(TABBABLE) ?? [];
	for (const candidate of candidates) {
		// A tooltip trigger opens its tooltip when it takes focus, and
		// that layer then eats the first Escape instead of the sheet.
		if (candidate.dataset["slot"] === "tooltip-trigger") continue;
		return candidate;
	}
	return null;
}

// Single source of truth for side-anchored task sheets across the app.
// Centralizing the header / scroll body shape here means a tweak to the
// chrome ships to every consumer at once. Drop down to `<Sheet>` and
// friends for one-off shapes the API doesn't cover.
export function AppSheet({
	open,
	onOpenChange,
	onOpenChangeComplete,
	heading,
	size = "default",
	toolbar,
	footer,
	className,
	children,
	finalFocus,
	initialFocus = "content",
	widenable = false,
}: AppSheetProps) {
	const [wide, setWide] = useState(false);
	const Icon = heading.icon;
	const description = heading.description;
	const popupRef = useRef<HTMLDivElement>(null);
	const toolbarRef = useRef<HTMLDivElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);

	// The default focus target is the first tabbable node — here the
	// header's chrome. Send focus to content instead (toolbar search, else
	// the body's first field). Without focusable content, the focus goes to
	// the first header control that has no tooltip.
	function focusContentOnOpen(): HTMLElement | true {
		return (
			firstTabbable(toolbarRef.current) ??
			firstTabbable(bodyRef.current) ??
			firstTabbable(popupRef.current) ??
			true
		);
	}

	return (
		<Sheet
			open={open}
			onOpenChange={onOpenChange}
			onOpenChangeComplete={onOpenChangeComplete}
		>
			<SheetContent
				variant="floating"
				ref={popupRef}
				tabIndex={initialFocus === "sheet" ? 0 : undefined}
				showCloseButton={false}
				initialFocus={() =>
					// A focused field opens the phone keyboard over the sheet. The
					// sheet opens from state, so Base UI does not know the input.
					initialFocus === "sheet" ||
					window.matchMedia("(pointer: coarse)").matches
						? popupRef.current
						: focusContentOnOpen()
				}
				finalFocus={finalFocus}
				className={cn(
					"flex flex-col gap-0 p-0",
					SIZE_CLASS[size],
					initialFocus === "sheet" &&
						"focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
					className,
					wide && SIZE_CLASS.wide,
				)}
			>
				{/* Linear-style: close sits inline with the title rather than
				 *  floating over the panel. Description + toolbar pin below. */}
				<SheetHeader className="gap-2 border-b px-4 py-3">
					<div className="flex items-center justify-between gap-2">
						<SheetTitle className="flex min-w-0 items-center gap-2">
							{Icon ? <Icon className="size-4 shrink-0" /> : null}
							<span className="truncate">{heading.title}</span>
						</SheetTitle>
						<div className="flex shrink-0 items-center gap-1">
							{heading.trailing}
							{widenable ? (
								<WidenToggle wide={wide} onWideChange={setWide} />
							) : null}
							<SheetClose
								render={
									<Button
										variant="ghost"
										size="icon-sm"
										className="text-muted-foreground hover:text-foreground"
									/>
								}
							>
								<CloseIcon className="size-4" />
								<span className="sr-only">{t`Close`}</span>
							</SheetClose>
						</div>
					</div>
					{description ? (
						<SheetDescription
							className={heading.showDescription ? undefined : "sr-only"}
						>
							{description}
						</SheetDescription>
					) : null}
					{toolbar ? (
						<div ref={toolbarRef} data-slot="app-sheet-toolbar">
							{toolbar}
						</div>
					) : null}
				</SheetHeader>
				<div
					ref={bodyRef}
					data-slot="app-sheet-body"
					className="min-h-0 flex-1 overflow-auto"
				>
					{children}
				</div>
				{footer ? (
					<div
						data-slot="app-sheet-footer"
						className="flex items-center justify-end gap-2 border-t px-4 py-3"
					>
						{footer}
					</div>
				) : null}
			</SheetContent>
		</Sheet>
	);
}

function WidenToggle({
	wide,
	onWideChange,
}: {
	wide: boolean;
	onWideChange: (wide: boolean) => void;
}) {
	const Icon = wide ? NarrowIcon : WidenIcon;
	return (
		<IconButton
			label={t`Wide panel`}
			// It carries the state, so the name stays the same.
			aria-pressed={wide}
			onClick={() => onWideChange(!wide)}
			// A phone sheet fills the screen.
			className="text-muted-foreground hover:text-foreground max-sm:hidden"
		>
			<Icon className="size-4" />
		</IconButton>
	);
}
