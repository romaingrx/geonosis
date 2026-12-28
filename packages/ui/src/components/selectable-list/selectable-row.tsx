import type { ReactNode } from "react";
import type { IconLike } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../ui/collapsible";
import { CollapsibleChevron } from "../collapsible-chevron";
import { Text } from "../text";

interface RowProps {
	/** Optional leading icon, rendered in a rounded tile. Pass the bare
	 *  component (`icon={ListIcon}`). */
	icon?: IconLike;
	/** Bold primary line. */
	title: ReactNode;
	/** Muted secondary line, single-line ellipsised by default. */
	description?: ReactNode;

	/** Node on the trailing edge, left of the control (a count, a badge).
	 *  When `detail` is set it becomes part of the disclosure trigger, so
	 *  keep it non-interactive there. */
	trailing?: ReactNode;
	className?: string;
}

interface DisclosureProps {
	/** Disclosure body. When present a chevron toggle renders and the node
	 *  mounts in a `<Collapsible>` below the row. */
	detail: ReactNode;
	/** Accessible label for the disclosure toggle, e.g. "Show details". */
	detailToggleLabel: string;
	/** Controlled disclosure; uncontrolled (internal) when omitted. */
	expanded?: boolean;
	onExpandedChange?: (expanded: boolean) => void;
}

/** A disclosure needs the name of its toggle, which shows only a chevron. */
export type SelectableRowProps = RowProps &
	(DisclosureProps | { [Key in keyof DisclosureProps]?: undefined });

/**
 * A row of a settings list — title, optional description and icon, a
 * trailing node, and an optional disclosure that reveals `detail` below.
 *
 * Render-from-props and domain-agnostic — feature code maps its data onto
 * these props and composes the rows in a {@link SelectableList}.
 */
export function SelectableRow({
	icon: Icon,
	title,
	description,
	trailing,
	detail,
	expanded,
	onExpandedChange,
	detailToggleLabel,
	className,
}: SelectableRowProps) {
	const hasDetail = detail != null;

	const iconTile = Icon ? (
		<div
			data-slot="selectable-row-icon"
			className={cn(
				"flex size-9 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground",
			)}
		>
			<Icon className="size-4" />
		</div>
	) : null;

	const bodyInner = (
		<>
			{iconTile}
			<div className="min-w-0 flex-1">
				<Text
					as="div"
					weight="medium"
					leading="tight"
					className="truncate"
					title={tooltipText(title)}
				>
					{title}
				</Text>
				{description ? (
					<Text
						as="div"
						size="caption"
						tone="muted"
						className="truncate"
						title={tooltipText(description)}
					>
						{description}
					</Text>
				) : null}
			</div>
		</>
	);

	const body = (
		<div className="flex min-w-0 flex-1 items-center gap-3">{bodyInner}</div>
	);

	const trailingNode = hasDetail ? (
		<CollapsibleTrigger
			data-slot="selectable-row-disclosure"
			aria-label={detailToggleLabel}
			className={cn(
				textVariants({ size: "caption", tone: "muted" }),
				"flex shrink-0 items-center gap-1 rounded-md px-2 py-1 transition-colors",
				"hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
			)}
		>
			{trailing}
			<CollapsibleChevron />
		</CollapsibleTrigger>
	) : trailing ? (
		<Text as="div" size="caption" tone="muted" className="shrink-0">
			{trailing}
		</Text>
	) : null;

	return (
		<Collapsible
			open={expanded}
			onOpenChange={(next) => onExpandedChange?.(next)}
			data-slot="selectable-row"
			className={cn(
				"group rounded-lg border text-left transition-colors",
				"hover:bg-accent/40",
				"has-focus-visible:ring-2 has-focus-visible:ring-ring",
				className,
			)}
		>
			<div className="flex items-center gap-3 p-3">
				{body}
				{trailingNode}
			</div>
			{hasDetail ? (
				<CollapsibleContent
					data-slot="selectable-row-detail"
					className="border-t p-3"
				>
					{detail}
				</CollapsibleContent>
			) : null}
		</Collapsible>
	);
}

/**
 * The full string to surface as a native `title` tooltip on a truncating
 * label, so cropped text stays recoverable on hover. Only a plain string
 * yields one — a composed node (a title with a trailing badge, say) has no
 * single string to show. The clip is visual only, so the full text is
 * already in the DOM for screen readers; `title` is the sighted-hover
 * affordance.
 */
function tooltipText(node: ReactNode): string | undefined {
	return typeof node === "string" ? node : undefined;
}
