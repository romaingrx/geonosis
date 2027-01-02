import type { DiffFile } from "./types";

export interface Folder {
	path: string;
	files: ReadonlyArray<{ name: string; file: DiffFile }>;
}

/** The folder, which ends with a slash or is empty, and the name of the file. */
export function splitPath(path: string): [folder: string, name: string] {
	const start = path.lastIndexOf("/") + 1;
	return [path.slice(0, start), path.slice(start)];
}

/** The files under their folders, in the order of the first file of each. */
export function foldersOf(
	files: ReadonlyArray<DiffFile>,
): ReadonlyArray<Folder> {
	const folders = new Map<string, Array<Folder["files"][number]>>();
	for (const file of files) {
		const [path, name] = splitPath(file.path);
		const inside = folders.get(path) ?? [];
		inside.push({ name, file });
		folders.set(path, inside);
	}
	return [...folders].map(([path, inside]) => ({ path, files: inside }));
}

/** All files, in the order in which the folders show them. */
export const filesIn = (
	folders: ReadonlyArray<Folder>,
): ReadonlyArray<DiffFile> =>
	folders.flatMap((folder) => folder.files.map(({ file }) => file));
