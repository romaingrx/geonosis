import { type RefObject, useRef } from "react";
import type { PopoverSheetProps } from "../../components/popover-sheet";
import type { PanelDraft } from "./panel-draft";

type OpenChangeHandler = NonNullable<PopoverSheetProps<string>["onOpenChange"]>;

interface FieldPanel {
	/** For `PanelDraftContext`, around the value panel. */
	draftRef: RefObject<PanelDraft | null>;
	onOpenChange: OpenChangeHandler;
}

/** Decides when the value panel of a field opens, closes, and stays. */
export function useFieldPanel(): FieldPanel {
	const draftRef = useRef<PanelDraft>(null);
	return {
		draftRef,
		onOpenChange: (open, details) => {
			const draft = draftRef.current;
			if (staysOpen(open, details.reason, draft?.isEdited() ?? false)) {
				details.cancel();
				return;
			}
			// The input that another field replaces gets no blur.
			if (open) draft?.commit();
		},
	};
}

/** Base UI closes the panel when the pointer leaves a hovered row, also
 *  after a press inside the panel, and on a second press on the row. And a
 *  pointer that only crosses another field must not take the panel from a
 *  person who types in it. */
function staysOpen(
	open: boolean,
	reason: Parameters<OpenChangeHandler>[1]["reason"],
	isEdited: boolean,
): boolean {
	if (reason === "trigger-hover") return !open || isEdited;
	return reason === "trigger-press" && !open;
}
