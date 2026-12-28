import { useIsMobile } from "../../../hooks/use-mobile";

/** Whether a value panel focuses its text field when it opens. A phone
 *  sheet does not, so the keyboard does not open over the sheet. */
export function useFieldAutoFocus(): boolean {
	return !useIsMobile();
}
