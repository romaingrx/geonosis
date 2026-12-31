import { type ReactNode, useCallback, useState } from "react";
import { createPortal } from "react-dom";

export interface DetailBodyProps {
	/** The `DetailHeader` of the record. */
	header: ReactNode;
	/** The `KeyFacts` of the record, under the header and over the tabs. */
	facts?: ReactNode;
	/** The `PropertyChips` of the record. A wide body shows them as rows
	 *  with labels at the top of the sidebar, a narrow body as chips under
	 *  the header and its key facts. A page that shows them after the
	 *  content on a narrow body puts them first in `reference`. */
	properties?: ReactNode;
	/** The rest of the sidebar, such as the people of the record. A narrow
	 *  body shows it under the properties. */
	aside?: ReactNode;
	/** The reference facts of the record, such as the facts of its
	 *  mission. A wide body shows them in the sidebar under the properties.
	 *  A narrow body shows them after the content, so the work comes
	 *  first. The body moves them in the DOM, not with CSS `order`, so the
	 *  focus order follows the visual order. A move keeps their state. */
	reference?: ReactNode;
	/** The tabs, or the `DetailLayout` of the sections. */
	children: ReactNode;
}

/**
 * The frame of a record page and of its peek. A wide body has a content
 * column of at most 720 px for the header and the body, and a 320 px
 * sidebar on its right that stays in place on every tab. The rule of the
 * sidebar runs down the full height of the body. The layout follows the
 * width of the body, not of the window: a peek sheet and a phone get one
 * column.
 *
 * The sidebar sticks at the top edge of the scroll area.
 */
export function DetailBody({
	header,
	facts,
	properties,
	aside,
	reference,
	children,
}: DetailBodyProps) {
	const hasReference = Boolean(reference);
	const [wide, bodyRef] = useWideBody(hasReference);
	// The reference renders once, into a host that moves between the slots.
	const [host] = useState(() => document.createElement("div"));
	const placeHost = useCallback(
		(slot: HTMLDivElement | null) => {
			slot?.append(host);
		},
		[host],
	);
	const referenceSlot = hasReference ? (
		<div ref={placeHost} className="min-w-0" />
	) : null;
	return (
		<div
			ref={bodyRef}
			data-slot="detail-body"
			className="@container/detail flex w-full min-w-0 flex-1 flex-col"
		>
			<div className="flex min-w-0 flex-1 flex-col gap-6 detail-wide:grid detail-wide:grid-cols-[minmax(0,1fr)_20rem] detail-wide:grid-rows-[auto_1fr] detail-wide:gap-x-10 detail-narrow:pb-8">
				<div className="flex min-w-0 flex-col gap-6 detail-wide:col-start-1 detail-wide:row-start-1 detail-wide:mx-auto detail-wide:w-full detail-wide:max-w-180">
					{header}
					{facts}
				</div>
				<aside
					data-slot="detail-body-sidebar"
					className="contents detail-wide:col-start-2 detail-wide:row-span-2 detail-wide:row-start-1 detail-wide:block detail-wide:min-w-0 detail-wide:border-l detail-wide:pl-6"
				>
					<div className="contents detail-wide:sticky detail-wide:top-0 detail-wide:flex detail-wide:flex-col detail-wide:gap-8">
						{properties ? (
							<div className="min-w-0 detail-narrow:-mt-2">{properties}</div>
						) : null}
						{wide ? referenceSlot : null}
						{aside ? <div className="min-w-0">{aside}</div> : null}
					</div>
				</aside>
				<div
					data-slot="detail-body-content"
					className="flex min-w-0 flex-col gap-6 detail-wide:col-start-1 detail-wide:row-start-2 detail-wide:mx-auto detail-wide:w-full detail-wide:max-w-180 detail-wide:pb-8"
				>
					{children}
				</div>
				{wide ? null : referenceSlot}
				{hasReference ? createPortal(reference, host) : null}
			</div>
		</div>
	);
}

/** The width of `detail-wide` in `globals.css`. */
const WIDE_REM = 56;

/** Whether the body is as wide as `detail-wide`, and the ref that
 *  measures it. A ref callback measures in the commit, so the first paint
 *  holds the reference in its place. */
function useWideBody(
	measure: boolean,
): [boolean, (body: HTMLDivElement | null) => (() => void) | undefined] {
	const [wide, setWide] = useState(false);
	const bodyRef = useCallback(
		(body: HTMLDivElement | null) => {
			if (!measure || body === null) return undefined;
			const rem = Number.parseFloat(
				getComputedStyle(document.documentElement).fontSize,
			);
			setWide(body.getBoundingClientRect().width >= WIDE_REM * rem);
			const observer = new ResizeObserver(([entry]) => {
				if (entry) setWide(entry.contentRect.width >= WIDE_REM * rem);
			});
			observer.observe(body);
			return () => observer.disconnect();
		},
		[measure],
	);
	return [wide, bodyRef];
}
