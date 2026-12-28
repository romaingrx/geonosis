import { type ReactNode, useId, useRef, useState } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";

export interface PropertyChipsProps {
	children: ReactNode;
}

/** The key properties of a record. A wide `DetailBody` shows them as rows
 *  in its sidebar, with one column of labels. A narrow one shows them as
 *  chips under the header. On a touch screen the chips stay on one row
 *  that scrolls sideways, so the body starts high on a phone. With a
 *  mouse they wrap, because a row without a scrollbar hides its end.
 *  The padding of the scrolling row holds the tap area and the focus
 *  ring of each chip. */
export function PropertyChips({ children }: PropertyChipsProps) {
	return (
		<dl
			data-slot="property-chips"
			className="flex min-w-0 flex-wrap items-center gap-1.5 detail-wide:grid detail-wide:grid-cols-[fit-content(8rem)_minmax(0,1fr)] detail-wide:gap-x-3 detail-wide:gap-y-0.5 detail-touch:-my-2 detail-touch:scrollbar-none detail-touch:flex-nowrap detail-touch:overflow-x-strip detail-touch:py-2"
		>
			{children}
		</dl>
	);
}

export interface PropertyChipProps {
	/** The field name. It shows before the value at every width. */
	label: string;
	/** Shows after the label in the tooltip, such as the shortcut of the
	 *  editor or the exact date. A tooltip does not show on touch, so it
	 *  must not hold data that the chip does not show. */
	hint?: ReactNode;
	/** Opens the editor of the property. Without it, the chip only shows
	 *  the value. Use `CommandPropertyChip` to bind a command. */
	onEdit?: () => void;
	/** The name of the editor, such as "Change priority…". Screen readers
	 *  read it after the value. */
	action?: string;
	/** The `aria-keyshortcuts` of the editor. */
	keyShortcuts?: string;
	children: ReactNode;
}

const CHIP =
	"group/chip flex h-7 min-w-0 max-w-full items-center gap-1.5 px-1.5 detail-wide:-ml-1.5";

const UNSEEN = '[aria-hidden="true"], .sr-only';

/** The text of the first part of `root` that ends in an ellipsis, such as
 *  a truncated name. An avatar is hidden from assistive technology and
 *  can overflow its box by a pixel, so the search skips it. The text
 *  leaves out what only a screen reader reads, such as "Open in Google
 *  Maps" after a link. */
function clippedText(root: HTMLElement | null): string | null {
	if (root === null) return null;
	// oxlint-disable-next-line dom/no-element-search -- the caller gives the content, and the search stays in the element of the chip.
	const parts = [root, ...root.querySelectorAll<HTMLElement>("*")];
	const clipped = parts.find(
		(part) =>
			part.closest('[aria-hidden="true"]') === null &&
			getComputedStyle(part).textOverflow === "ellipsis" &&
			part.scrollWidth > part.clientWidth,
	);
	if (clipped === undefined) return null;
	const seen = clipped.cloneNode(true);
	if (!(seen instanceof HTMLElement)) return null;
	// oxlint-disable-next-line dom/no-element-search -- the search reads a copy that is not on the page.
	for (const unseen of seen.querySelectorAll(UNSEEN)) unseen.remove();
	return seen.textContent === "" ? null : seen.textContent;
}

/** One property of the record: in the sidebar, the label and the value
 *  on one row; under a narrow header, a chip with the label and the value.
 *  A value that does not fit truncates, and its tooltip shows it in
 *  full. */
export function PropertyChip({
	label,
	hint,
	onEdit,
	action,
	keyShortcuts,
	children,
}: PropertyChipProps) {
	const labelId = useId();
	const valueRef = useRef<HTMLSpanElement>(null);
	const [fullText, setFullText] = useState<string | null>(null);
	const value = (
		<span ref={valueRef} className="flex max-w-full min-w-0 items-center">
			{children}
		</span>
	);
	const trigger = onEdit ? (
		<button
			type="button"
			data-slot="property-chip-edit"
			onClick={onEdit}
			aria-describedby={labelId}
			aria-keyshortcuts={keyShortcuts}
			className={cn(
				CHIP,
				"touch-hit-area relative cursor-pointer rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
			)}
		>
			{value}
			{action ? <span className="sr-only">{`, ${action}`}</span> : null}
		</button>
	) : (
		<span className={CHIP}>{value}</span>
	);
	return (
		<div
			data-slot="property-chip"
			className="flex min-w-0 items-center rounded-md border pl-2 detail-wide:col-span-2 detail-wide:grid detail-wide:grid-cols-subgrid detail-wide:rounded-none detail-wide:border-0 detail-wide:pl-0 detail-touch:shrink-0"
		>
			<dt
				id={labelId}
				className={cn(textVariants({ tone: "muted" }), "shrink-0 truncate")}
			>
				{label}
			</dt>
			<dd className={cn(textVariants(), "flex max-w-full min-w-0")}>
				<Tooltip
					onOpenChange={(open) => {
						if (open) setFullText(clippedText(valueRef.current));
					}}
				>
					<TooltipTrigger render={trigger} />
					<TooltipContent className="flex max-w-xs flex-wrap items-center gap-x-2">
						<span>{label}</span>
						{fullText === null ? null : (
							<span className="wrap-break-word text-foreground">
								{fullText}
							</span>
						)}
						{hint}
					</TooltipContent>
				</Tooltip>
			</dd>
		</div>
	);
}
