export type DiffFileChange =
	| { kind: "added" | "modified" | "removed" }
	| { kind: "renamed"; from: string };

export interface DiffFile {
	path: string;
	change: DiffFileChange;
	added: number;
	removed: number;
	/** What git prints from the first `@@`. Null when there is nothing to
	 *  show, for example for a binary file. */
	patch: string | null;
}

export const DIFF_LAYOUTS = ["unified", "split"] as const;
export type DiffLayout = (typeof DIFF_LAYOUTS)[number];
