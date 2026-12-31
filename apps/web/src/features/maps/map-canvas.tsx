import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import type { Drawing } from "./drawing";
import { BOX, layoutDrawing, type PlacedBox } from "./layout";
import { MapLines } from "./map-lines";

interface MapCanvasProps {
	drawing: Drawing;
	/** Draws one box. */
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
