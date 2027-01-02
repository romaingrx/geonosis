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

/** A line of a change, by its numbers in the file. */
export type DiffLine = { path: string } & (
	| { kind: "new"; number: number }
	/** It was there before. Without a number after the change, it is gone. */
	| { kind: "old"; before: number; number: number | undefined }
);

export const DIFF_LAYOUTS = ["unified", "split"] as const;
export type DiffLayout = (typeof DIFF_LAYOUTS)[number];
