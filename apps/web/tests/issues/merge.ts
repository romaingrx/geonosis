import type {
	ChangedCode,
	ChangedFile,
	Decision,
	PartCode,
	PartDifference,
} from "@geonosis/logic/issues";

export const A = "a".repeat(40);
export const B = "b".repeat(40);
export const C = "c".repeat(40);

export const SHOP = { repo: "ada/shop", base: A, head: B, title: null };
export const DOCS = { repo: "ada/docs", base: B, head: C, title: null };

export const merge = (id: number, code: PartDifference[]): Decision => ({
	id: `01a2c1ba-0000-7000-8000-00000000000${id}`,
	product: "shop",
	subject: { kind: "merge", issue: 7, code },
	version: `version ${id}`,
	question: "Can these commits go to main?",
	input: { kind: "pick", options: ["yes", "no"] },
	state: { kind: "open", asked: "ada" },
});

export const AT = "2026-12-31T10:00:00Z";

export const answered = (
	decision: Decision,
	reason: { kind: "shown"; text: string } | null,
): Decision => ({
	...decision,
	state: {
		kind: "answered",
		asked: "ada",
		answer: {
			option: "yes",
			reason,
			by: { kind: "person", login: "ada" },
			at: AT,
		},
	},
});

export const file = (
	path: string,
	added: number,
	rest: Partial<ChangedFile> = {},
): ChangedFile => ({
	path,
	change: { kind: "modified" },
	added,
	removed: 0,
	patch: `@@ -1,0 +1,${added} @@\n${"+new\n".repeat(added)}`.trimEnd(),
	...rest,
});

export const BUILD = {
	run: "01a2c1ba-0000-7000-8000-0000000000b1",
	number: 1,
};

export const changedCode = (...parts: PartCode[]): ChangedCode => ({
	build: BUILD,
	parts,
});

export const part = (
	difference: PartDifference,
	files: ChangedFile[],
	isWhole = true,
): PartCode => ({ difference, files, is_whole: isWhole });
