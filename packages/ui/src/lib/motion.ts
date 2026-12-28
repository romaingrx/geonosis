/**
 * The shared motion values: `ease-out` for an element that enters or leaves,
 * `ease-standard` for an element that moves on screen, never bouncy.
 */

/** The curves as raw CSS strings, for WAAPI callers that cannot read the
 *  `--ease-out` and `--ease-standard` tokens. Must match theme.css. */
export const EASE_OUT_CSS = "cubic-bezier(0.23, 1, 0.32, 1)";
export const EASE_STANDARD_CSS = "cubic-bezier(0.4, 0, 0.2, 1)";

/**
 * The open and close of a popup that a trigger anchors: a menu, a
 * popover, a select, a hover card or a tooltip. It grows out of the point
 * where it meets the trigger: Base UI sets `--transform-origin` from the
 * side and the alignment. Base UI also sets
 * `data-starting-style` and `data-ending-style`, so a CSS transition runs,
 * and it reverses from where it is when the user closes the popup while it
 * opens.
 */
export const POPUP_MOTION =
	"origin-(--transform-origin) transition-[opacity,translate,scale] duration-160 ease-out data-ending-style:duration-100 data-starting-style:scale-96 data-starting-style:opacity-0 data-ending-style:opacity-0 data-[side=bottom]:data-starting-style:-translate-y-1 data-[side=top]:data-starting-style:translate-y-1 data-[side=left]:data-starting-style:translate-x-1 data-[side=right]:data-starting-style:-translate-x-1";

/** The open and close of a centered modal popup: it fades and scales
 *  from 0.96. */
export const MODAL_MOTION =
	"transition-[opacity,scale] duration-240 ease-out data-ending-style:duration-160 data-starting-style:opacity-0 data-starting-style:scale-96 data-ending-style:opacity-0 data-ending-style:scale-96";

/** The fade of the backdrop under a modal popup. */
export const BACKDROP_MOTION =
	"transition-opacity duration-240 ease-out data-ending-style:duration-160 data-starting-style:opacity-0 data-ending-style:opacity-0";
