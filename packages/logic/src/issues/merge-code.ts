import type {
	Decision,
	DecisionSubject,
	PartDifference,
} from "@geonosis/api/types";

/** The code that a question is about, which only a merge has. */
export const codeOf = (
	subject: DecisionSubject,
): ReadonlyArray<PartDifference> =>
	subject.kind === "merge" ? subject.code : [];

/** The question about a merge that waits for an answer. */
export const openMerge = (
	decisions: ReadonlyArray<Decision>,
): Decision | undefined =>
	decisions.find(
		({ subject, state }) => subject.kind === "merge" && state.kind === "open",
	);

/** Whether both have the same commits, in the same order. */
export const isSameCode = (
	some: ReadonlyArray<PartDifference>,
	other: ReadonlyArray<PartDifference>,
): boolean =>
	some.length === other.length &&
	some.every((part, index) => {
		const match = other[index];
		return (
			part.repo === match?.repo &&
			part.base === match.base &&
			part.head === match.head
		);
	});

/** The address of the same difference on GitHub. */
export const gitHubUrl = ({ repo, base, head }: PartDifference): string =>
	`https://github.com/${repo}/compare/${base}...${head}`;
