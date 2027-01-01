import type { DiffFile } from "./types";

export interface Folder {
	path: string;
	files: ReadonlyArray<{ name: string; file: DiffFile }>;
}

/** The files under their folders, in the order of the first file of each. */
export function foldersOf(
	files: ReadonlyArray<DiffFile>,
): ReadonlyArray<Folder> {
	const folders = new Map<string, Array<Folder["files"][number]>>();
	for (const file of files) {
		const start = file.path.lastIndexOf("/") + 1;
		const path = file.path.slice(0, start);
		const inside = folders.get(path) ?? [];
		inside.push({ name: file.path.slice(start), file });
		folders.set(path, inside);
	}
	return [...folders].map(([path, inside]) => ({ path, files: inside }));
}

/** All files, in the order in which the folders show them. */
export const filesIn = (
	folders: ReadonlyArray<Folder>,
): ReadonlyArray<DiffFile> =>
	folders.flatMap((folder) => folder.files.map(({ file }) => file));
