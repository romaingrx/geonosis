import { type CommentPart, partKey } from "@geonosis/logic/comments";
import {
	askedRunIds,
	type ChangeDetails,
	type Issue,
} from "@geonosis/logic/issues";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { CommentedPart, type IssueComments } from "../../comments/embeds";
import {
	ApprovedGoalLink,
	CommentedGoalText,
	GoalWords,
} from "../../goals/embeds";
import { OtherComments } from "../comments/other-comments";
import { CoverList } from "./cover-list";
import { MapChange } from "./map-change";
import { OpenDecisions } from "./open-decisions";

const aboutCriterion = ({ id, revision }: { id: string; revision: number }) =>
	({ kind: "cover", cover: { kind: "criterion", id, revision } }) as const;

interface IssueChangeProps {
	issue: Issue;
	change: ChangeDetails;
	comments: IssueComments;
	description: ReactNode;
}

export function IssueChange({
	issue,
	change,
	comments,
	description,
}: IssueChangeProps) {
	const { t } = useLingui();
	const { goal, decisions } = change;
	const isGoalAsked = decisions.some(
		({ subject, state }) => subject.kind === "goal" && state.kind === "open",
	);
	const isMapAsked = decisions.some(
		({ subject, state }) =>
			subject.kind === "map_change" && state.kind === "open",
	);
	const criteria = goal?.text.criteria ?? [];
	const criteriaKeys = new Set(
		criteria.map((one) => partKey(aboutCriterion(one))),
	);
	const plannedKeys = new Set([
		...change.covers.map(({ covered }) =>
			partKey({ kind: "cover", cover: covered }),
		),
		...change.planned_map.map((difference) =>
			partKey({ kind: "map_change", difference }),
		),
	]);
	const askedRuns = askedRunIds(decisions, change.runs);
	const isShown = (about: CommentPart) => {
		if (about.kind !== "passage") {
			const key = partKey(about);
			return plannedKeys.has(key) || (isGoalAsked && criteriaKeys.has(key));
		}
		const { source } = about;
		switch (source.kind) {
			case "run":
				return askedRuns.has(source.run);
			case "question":
				return decisions.some(
					({ id, state }) => id === source.decision && state.kind === "open",
				);
			case "document":
				// The page shows the words of its goal only while it asks about them.
				return source.document !== goal?.document || isGoalAsked;
		}
	};
	const isCurrent = (about: CommentPart) => {
		// Its words keep their place in the text, or say that they are gone.
		if (about.kind === "passage") return true;
		const key = partKey(about);
		return plannedKeys.has(key) || criteriaKeys.has(key);
	};
	const mapChange = (
		<MapChange
			product={issue.product}
			planned={change.planned_map}
			proof={change.proof}
			comments={comments}
			size={isMapAsked ? "group" : "section"}
		/>
	);
	return (
		<>
			<OpenDecisions
				issue={issue.number}
				decisions={decisions}
				runs={change.runs}
				goalChange={goal ? <ApprovedGoalLink goal={goal} /> : null}
				mapChange={mapChange}
				comments={comments}
			/>
			{description}
			{goal && isGoalAsked ? (
				<Section title={t`The goal`}>
					<GoalWords
						text={goal.text}
						renderText={(field) => (
							<CommentedGoalText
								goal={goal}
								field={field}
								comments={comments}
							/>
						)}
						renderCriterion={(criterion, row) => {
							const about = aboutCriterion(criterion);
							// The row under "What must be true" has its comments.
							if (plannedKeys.has(partKey(about))) return row({});
							return (
								<CommentedPart
									comments={comments}
									about={about}
									name={inlineMarkdownText(criterion.text)}
								>
									{row}
								</CommentedPart>
							);
						}}
					/>
				</Section>
			) : null}
			<CoverList
				covers={change.covers}
				proof_kind={change.proof_kind}
				comments={comments}
			/>
			{isMapAsked ? null : mapChange}
			<OtherComments
				goal={goal}
				comments={comments}
				isShown={isShown}
				isCurrent={isCurrent}
			/>
		</>
	);
}
