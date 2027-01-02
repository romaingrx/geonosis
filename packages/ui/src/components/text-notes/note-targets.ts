import { createContext, use } from "react";

/** The first words of a note, and the button in them that opens it. */
export interface NotePlace {
	words: HTMLElement;
	/** Null in a link, and where the words open another note. */
	control: HTMLElement | null;
}

/** What the words of a text need from the text around them. */
interface NoteTargets {
	/** The note that is open. */
	opened: string | null;
	open: (note: string, from: HTMLElement | null) => void;
	/** The marker then stands in the line of these words. */
	putAt: (note: string, place: NotePlace) => () => void;
}

export const NoteTargetsContext = createContext<NoteTargets | null>(null);

export function useNoteTargets(): NoteTargets {
	const targets = use(NoteTargetsContext);
	if (targets === null) throw new Error("NotedWords must be in a <NotedText>.");
	return targets;
}
