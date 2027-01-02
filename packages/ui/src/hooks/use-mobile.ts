import { mediaQueryHook } from "./media-query";

/** The first viewport width that is not a phone. */
export const MOBILE_BREAKPOINT = 768;

/** Whether the window is as narrow as a phone. */
export const useIsMobile = mediaQueryHook(
	`(max-width: ${MOBILE_BREAKPOINT - 1}px)`,
);
