import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import type { Drawing } from "./drawing";
import { BOX, layoutDrawing, type PlacedBox } from "./layout";
import { MapLines } from "./map-lines";

interface MapCanvasProps {
	drawing: Drawing;
	/** Draws one box, such as {@link MapBox}. */
	children: (box: PlacedBox) => ReactNode;
}

/** The boxes and lines of a map. It scrolls inside itself, so a wide map never makes the
 *  page wider. */
export function MapCanvas({ drawing, children }: MapCanvasProps) {
	const { t } = useLingui();
	const placed = layoutDrawing(drawing);
	return (
		<section
			aria-label={t`Drawing of the map`}
			// A keyboard scrolls it, also when no box takes the focus.
			// oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
			tabIndex={0}
			className="overflow-x-auto rounded-lg border bg-well outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<div
				className="relative mx-auto"
				style={{ width: placed.width, height: placed.height }}
			>
				<MapLines {...placed} />
				{placed.boxes.map((box) => (
					<div
						key={box.id}
						className="absolute"
						style={{ left: box.left, top: box.top, ...BOX }}
					>
						{children(box)}
					</div>
				))}
			</div>
		</section>
	);
}

/** The look of a box, for the element that the caller renders. */
export function boxClass({ kind, mark }: PlacedBox): string {
	return cn(
		textVariants({ weight: "medium", leading: "tight" }),
		"flex size-full flex-col items-center justify-center rounded-lg border bg-card px-2 text-center",
		kind === "system" && "border-dashed bg-transparent text-muted-foreground",
		mark === "added" && "border-primary",
		mark === "removed" &&
			"border-dashed bg-transparent text-muted-foreground line-through",
	);
}

export function BoxText({ box: { id, kind, mark } }: { box: PlacedBox }) {
	const { t } = useLingui();
	const note = {
		added: t`New`,
		removed: t`Removed`,
		same: kind === "system" ? t`Outside` : null,
	}[mark];
	return (
		<>
			<span className="max-w-full truncate">{id}</span>
			{note === null ? null : (
				<span
					className={cn(
						textVariants({ size: "caption" }),
						"inline-block",
						mark === "added" ? "text-primary" : "text-muted-foreground",
					)}
				>
					{note}
				</span>
			)}
		</>
	);
}
