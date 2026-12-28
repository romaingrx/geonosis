import type { ReactNode } from "react";
import { SurfaceTitle } from "../../components/heading";

export interface DetailHeaderProps {
	/** The record in human words. The breadcrumb shows its identifier. */
	title: ReactNode;
	/** Set only when `title` shows no value. Screen readers then read this
	 *  label, not the missing-value mark. */
	titleLabel?: string;
	/** The chips after the title, such as the status. */
	badges?: ReactNode;
	/** The one muted line of facts: a `MetaRow`. */
	meta?: ReactNode;
	/** The primary action, as a small button. Its slot hides when the
	 *  action renders nothing. */
	action?: ReactNode;
	/** The "…" menu of the record. */
	menu?: ReactNode;
}

/**
 * The title block of every record page: the title with its status, and
 * one line of facts. The menu stays on the line of the title. The primary action sits just before it, but a narrow body puts
 * the action under the facts, so the title keeps the width of the
 * column. The facts take the full width under both.
 */
export function DetailHeader({
	title,
	titleLabel,
	badges,
	meta,
	action,
	menu,
}: DetailHeaderProps) {
	return (
		<header
			data-slot="detail-header"
			className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1"
		>
			<div className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
				<SurfaceTitle
					size="page"
					aria-label={titleLabel}
					className="line-clamp-2 max-w-full min-w-0 wrap-break-word"
				>
					{title}
				</SurfaceTitle>
				{badges}
			</div>
			{meta ? (
				<div className="col-span-2 row-start-2 min-w-0 empty:hidden">
					{meta}
				</div>
			) : null}
			{action || menu ? (
				<div
					data-slot="detail-header-actions"
					className="col-start-2 row-start-1 flex h-7 items-center gap-1.5 detail-narrow:contents"
				>
					{action ? (
						<div
							data-slot="detail-header-action"
							className="flex empty:hidden detail-narrow:col-span-2 detail-narrow:row-start-3 detail-narrow:mt-2"
						>
							{action}
						</div>
					) : null}
					{menu ? (
						<div className="flex h-7 items-center detail-narrow:col-start-2 detail-narrow:row-start-1">
							{menu}
						</div>
					) : null}
				</div>
			) : null}
		</header>
	);
}
