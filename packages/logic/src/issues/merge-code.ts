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
const openMerge = (decisions: ReadonlyArray<Decision>): Decision | undefined =>
	decisions.find(
		({ subject, state }) => subject.kind === "merge" && state.kind === "open",
	);

/** Whether both have the same commits, in the same order. */
const isSameCode = (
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

/** Why a merge does not wait for an answer about some code. */
export interface StaleCode {
	reason: "changed" | "settled";
	/** The question about a merge that waits instead. */
	waiting: Decision | undefined;
}

/** Null while the question `asked` waits, and after its answer until other code
 *  waits. A question that is gone needs no answer any more. */
export function staleCode(
	decisions: ReadonlyArray<Decision>,
	asked: Decision["id"],
	code: ReadonlyArray<PartDifference>,
): StaleCode | null {
	const question = decisions.find(({ id }) => id === asked);
	if (question?.state.kind === "open") return null;
	const waiting = openMerge(decisions);
	if (waiting && !isSameCode(codeOf(waiting.subject), code)) {
		return { reason: "changed", waiting };
	}
	return question ? null : { reason: "settled", waiting };
}

/** The address of the same difference on GitHub. */
export const gitHubUrl = ({ repo, base, head }: PartDifference): string =>
	`https://github.com/${repo}/compare/${base}...${head}`;
