import {
	createContext,
	type Ref,
	useContext,
	useImperativeHandle,
} from "react";

/** What a person typed in a value panel and did not apply yet. */
export interface PanelDraft {
	isEdited: () => boolean;
	/** Applies the draft as a blur of its input does. */
	commit: () => void;
}

/** The ref of the popover that holds the panel. A popover that shows one
 *  field only needs no draft, so it gives none. */
export const PanelDraftContext = createContext<Ref<PanelDraft>>(null);

/** Gives the draft of a value panel to the popover that holds it. */
export function usePanelDraft(draft: PanelDraft): void {
	useImperativeHandle(useContext(PanelDraftContext), () => draft);
}
