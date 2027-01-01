import {
	type ChangeTypes,
	type FileDiffMetadata,
	processFile,
} from "@pierre/diffs";
import type { DiffFile } from "./types";
import { visible } from "./visible";

/** The parser only finds a change under a header. The names come from the
 *  file itself, because a path can hold what a header cannot. */
const HEADER = "diff --git a/file b/file\n--- a/file\n+++ b/file\n";

export function fileDiff({ path, change, patch }: DiffFile): FileDiffMetadata {
	const parsed = processFile(HEADER + visible(patch ?? ""), {
		isGitDiff: true,
		throwOnError: true,
	});
	if (parsed === undefined) throw new Error("This patch has no file.");
	return {
		...parsed,
		name: visible(path),
		prevName: change.kind === "renamed" ? visible(change.from) : undefined,
		type: typeOf(change.kind, patch),
	};
}

function typeOf(
	kind: DiffFile["change"]["kind"],
	patch: string | null,
): ChangeTypes {
	switch (kind) {
		case "added":
			return "new";
		case "modified":
			return "change";
		case "removed":
			return "deleted";
		case "renamed":
			return patch === null ? "rename-pure" : "rename-changed";
	}
}
