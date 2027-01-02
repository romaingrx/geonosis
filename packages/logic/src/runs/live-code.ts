import type { ChangedFile, CodePiece, LiveCodePage } from "@geonosis/api/types";

interface LiveFile {
	repo: string;
	file: ChangedFile;
}

/** What a build changed until now. */
export interface LiveCode {
	files: ReadonlyArray<LiveFile>;
	/** Nothing comes any more. */
	isComplete: boolean;
	/** False when the agent can have changed more. */
	isCurrent: boolean;
	/** Where the next pieces start. */
	next: string | undefined;
}

export const NO_CODE: LiveCode = {
	files: [],
	isComplete: false,
	isCurrent: false,
	next: undefined,
};

/** Only the newest piece of a file counts. */
export function withPage(code: LiveCode, page: LiveCodePage): LiveCode {
	const files = new Map(code.files.map((one) => [keyOf(one), one]));
	for (const piece of page.items) {
		switch (piece.kind) {
			case "changed":
				files.set(keyOf(piece), fileOf(piece));
				break;
			case "restored":
				files.delete(keyOf({ repo: piece.repo, file: piece }));
				break;
			case "end":
				break;
		}
	}
	return {
		files: [...files.values()],
		isComplete:
			code.isComplete || page.items.some(({ kind }) => kind === "end"),
		isCurrent: page.is_current,
		next: page.next,
	};
}

const fileOf = ({
	repo,
	file,
}: Extract<CodePiece, { kind: "changed" }>): LiveFile => ({ repo, file });

const keyOf = ({
	repo,
	file,
}: {
	repo: string;
	file: Pick<ChangedFile, "path">;
}): string => JSON.stringify([repo, file.path]);
