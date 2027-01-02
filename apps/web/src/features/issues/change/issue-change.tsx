import { type CommentPart, partKey } from "@geonosis/logic/comments";
import {
	askedRunIds,
	type ChangeDetails,
	type Issue,
} from "@geonosis/logic/issues";
import {
	InlineMarkdown,
	inlineMarkdownText,
} from "@geonosis/ui/components/markdown";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { CommentedPart, type IssueComments } from "../../comments/embeds";
import {
	ApprovedGoalLink,
	CommentedGoalText,
	GoalWords,
} from "../../goals/embeds";
import { OtherComments } from "../comments/other-comments";
import { CoverList } from "./cover-list";
import { GoalAnswers } from "./goal-answers";
import { MapChange } from "./map-change";
import { OpenDecisions } from "./open-decisions";

const aboutCriterion = ({ id, revision }: { id: string; revision: number }) =>
	({ kind: "cover", cover: { kind: "criterion", id, revision } }) as const;

interface IssueChangeProps {
	issue: Issue;
	change: ChangeDetails;
	comments: IssueComments;
}

export function IssueChange({ issue, change, comments }: IssueChangeProps) {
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
		return about.source.kind === "document" || askedRuns.has(about.source.run);
	};
	const isCurrent = (about: CommentPart) => {
		// Its words keep their place in the text, or say that they are gone.
		if (about.kind === "passage") return true;
		const key = partKey(about);
		return plannedKeys.has(key) || criteriaKeys.has(key);
	};
	const isOnInterface = [...comments.all, ...comments.drafts].some(
		({ about }) =>
			about.kind === "passage" &&
			about.source.kind === "document" &&
			about.source.field === "interface",
	);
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
			{goal ? (
				<Section
					title={<InlineMarkdown source={goal.text.outcome} />}
					className="gap-1.5"
				>
					{isGoalAsked ? (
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
					) : (
						<div className={textVariants({ tone: "muted" })}>
							<CommentedGoalText goal={goal} field="why" comments={comments} />
							{isOnInterface ? (
								<Section title={t`Interface`} size="group">
									<CommentedGoalText
										goal={goal}
										field="interface"
										comments={comments}
									/>
								</Section>
							) : null}
						</div>
					)}
					<GoalAnswers goal={goal} decisions={decisions} />
				</Section>
			) : null}
			<CoverList covers={change.covers} comments={comments} />
			{isMapAsked ? null : mapChange}
			<OtherComments
				comments={comments}
				isShown={isShown}
				isCurrent={isCurrent}
			/>
		</>
	);
}
