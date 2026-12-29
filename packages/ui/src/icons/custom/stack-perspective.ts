import { createLucideIcon, type LucideIconNode } from "lucide-react";

/**
 * Three stacked cards in perspective — dominant front card, two
 * receding edges above (Linear's saved-views metaphor). Refines
 * lucide's `GalleryVerticalEnd`, which is bottom-heavy: here the ink
 * spans y 2–22 (stroke half-width included), giving balanced 2px
 * canvas padding top and bottom.
 *
 * Contract: geometry-only children — the `createLucideIcon` shell
 * supplies the 24×24 viewBox, 2px centered `currentColor` stroke, and
 * round caps/joins. ≥1px canvas padding, ≥2px gaps between elements,
 * rx 2 on shapes ≥8px.
 */
const node: LucideIconNode[] = [
	["path", { d: "M7 3h10", key: "back" }],
	["path", { d: "M5 7h14", key: "middle" }],
	[
		"rect",
		{ x: "3", y: "11", width: "18", height: "10", rx: "2", key: "front" },
	],
];

export const StackPerspective = createLucideIcon("stack-perspective", node);
