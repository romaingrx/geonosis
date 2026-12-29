import { createLucideIcon, type LucideIconNode } from "lucide-react";

/**
 * Three horizontal lines of diminishing width — the Linear-style
 * "funnel as lines" filter metaphor.
 *
 * Contract: geometry-only children — the `createLucideIcon` shell
 * supplies the 24×24 viewBox, 2px centered `currentColor` stroke, and
 * round caps/joins. ≥1px canvas padding, ≥2px gaps between elements,
 * rx 2 on shapes ≥8px.
 */
const node: LucideIconNode[] = [
	["path", { d: "M4 6h16", key: "top" }],
	["path", { d: "M7 12h10", key: "middle" }],
	["path", { d: "M10 18h4", key: "bottom" }],
];

export const FilterLines = createLucideIcon("filter-lines", node);
