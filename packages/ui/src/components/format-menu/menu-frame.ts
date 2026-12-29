const VIEWPORT_MARGIN = 8;

/** The frame of a toolbar that floats over an editor. On a phone it scrolls. */
export const MENU_CLASS =
	"z-50 flex max-w-[calc(100vw-(--spacing(4)))] items-center gap-0.5 overflow-x-strip rounded-lg border bg-popover p-0.5 text-popover-foreground shadow-float *:shrink-0";

/** Keeps a toolbar and its shadow inside the viewport. */
export const MENU_POSITION = { shift: { padding: VIEWPORT_MARGIN } };
