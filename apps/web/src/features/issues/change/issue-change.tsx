import type { Client } from "@geonosis/api/client";
import type { ChangeDetails, CommentPart, Issue } from "@geonosis/logic/issues";
import {
	InlineMarkdown,
	inlineMarkdownText,
	MarkdownView,
} from "@geonosis/ui/components/markdown";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Section } from "@geonosis/ui/patterns/section";
import { GoalWords } from "../../goals/goal-words";
import { CommentedPart } from "../comments/commented-part";
import { OtherComments } from "../comments/other-comments";
import { partKey } from "../comments/part-key";
import type { Comments } from "../comments/use-comments";
import { askedRunIds } from "./asked-run-of";
import { CoverList } from "./cover-list";
import { GoalAnswers } from "./goal-answers";
import { MapChange } from "./map-change";
import { OpenDecisions } from "./open-decisions";

const aboutCriterion = ({
	id,
	revision,
}: {
	id: string;
	revision: number;
}): CommentPart => ({
	kind: "cover",
	cover: { kind: "criterion", id, revision },
});

interface IssueChangeProps {
	client: Client;
	issue: Issue;
	change: ChangeDetails;
	comments: Comments;
}

export function IssueChange({
	client,
	issue,
	change,
	comments,
}: IssueChangeProps) {
	const { goal, decisions } = change;
	const isGoalAsked = decisions.some(
		({ subject, state }) => subject.kind === "goal" && state.kind === "open",
	);
	const isMapAsked = decisions.some(
		({ subject, state }) =>
			subject.kind === "map_change" && state.kind === "open",
	);
	const criteria = (goal?.text.criteria ?? []).map((one) =>
		aboutCriterion(one),
	);
	const planned: CommentPart[] = [
		...change.covers.map(
			({ covered }) => ({ kind: "cover", cover: covered }) as const,
		),
		...change.planned_map.map(
			(difference) => ({ kind: "map_change", difference }) as const,
		),
	];
	const askedRuns = askedRunIds(decisions, change.runs);
	const passages = comments.open
		.map(({ about }) => about)
		.filter(
			(about) => about.kind === "run_passage" && askedRuns.has(about.run),
		);
	const plannedKeys = new Set(planned.map((part) => partKey(part)));
	const mapChange = (
		<MapChange
			client={client}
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
				client={client}
				issue={issue.number}
				decisions={decisions}
				runs={change.runs}
				mapChange={mapChange}
				comments={comments}
			/>
			{goal ? (
				<Section
					title={<InlineMarkdown source={goal.text.outcome} />}
					className="gap-1.5"
				>
					{isGoalAsked ? (
						<GoalWords
							text={goal.text}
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
					) : (
						<MarkdownView
							source={goal.text.why}
							className={textVariants({ tone: "muted" })}
						/>
					)}
					<GoalAnswers goal={goal} decisions={decisions} />
				</Section>
			) : null}
			<CoverList covers={change.covers} comments={comments} />
			{isMapAsked ? null : mapChange}
			<OtherComments
				comments={comments}
				shown={[...planned, ...passages, ...(isGoalAsked ? criteria : [])]}
				current={[...planned, ...criteria]}
			/>
		</>
	);
}
