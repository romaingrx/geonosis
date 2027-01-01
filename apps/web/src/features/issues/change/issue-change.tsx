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
import { useComments } from "../comments/use-comments";
import { AnsweredDecisions } from "./answered-decisions";
import { CoverList } from "./cover-list";
import { MapChange } from "./map-change";
import { OpenDecisions } from "./open-decisions";
import { RunList } from "./run-list";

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
}

export function IssueChange({ client, issue, change }: IssueChangeProps) {
	const { goal, decisions } = change;
	const isGoalAsked = decisions.some(
		({ subject, state }) => subject.kind === "goal" && state.kind === "open",
	);
	const isMapAsked = decisions.some(
		({ subject, state }) =>
			subject.kind === "map_change" && state.kind === "open",
	);
	const comments = useComments({
		client,
		issue: issue.number,
		open: change.comments,
	});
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
				openComments={change.comments.length}
			/>
			<div className="flex flex-col gap-5 empty:hidden">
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
					</Section>
				) : null}
				<AnsweredDecisions decisions={decisions} />
			</div>
			<CoverList covers={change.covers} comments={comments} />
			{isMapAsked ? null : mapChange}
			<OtherComments
				comments={comments}
				shown={isGoalAsked ? [...planned, ...criteria] : planned}
				current={[...planned, ...criteria]}
			/>
			<RunList runs={change.runs} />
		</>
	);
}
