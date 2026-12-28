/**
 * In-house glyphs on the Lucide contract. Authored one-per-file via
 * `createLucideIcon`, so each component is identical in prop surface
 * and rendering shell (24×24 viewBox, 2px centered stroke, round
 * caps/joins, `currentColor`) to stock Lucide. Names describe what
 * the glyph DEPICTS — semantic aliasing happens in `../core` /
 * `../domain`. Every export here is gated by
 * `tests/icons/custom-contract.test.tsx` and reviewed at 16px in the
 * design-system icons tab.
 */
export { FilterLines } from "./filter-lines";
export { StackPerspective } from "./stack-perspective";
