import {
	commentKeys,
	documentCommentsQueryOptions,
} from "@geonosis/logic/comments";
import { toDisplayableError } from "@geonosis/logic/errors";
import type { Goal, GoalText } from "@geonosis/logic/goals";
import { UnsavedChangesGuard } from "@geonosis/ui/forms";
import { DetailBody, DetailLayout } from "@geonosis/ui/patterns/detail-layout";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useApiClient } from "../../use-api-client";
import { useComments } from "../comments/embeds";
import { CommentedGoalText } from "./commented-goal-text";
import { GoalEditor } from "./goal-editor";
import type { GoalTextField } from "./goal-fields";
import { GoalHeader } from "./goal-header";
import { GoalProperties } from "./goal-properties";
import { GoalVersions } from "./goal-versions";
import { GoalWords } from "./goal-words";

interface GoalPageProps {
	goal: Goal;
	/** The words of an older version, for a person who restores it. */
	restored?: GoalText;
	/** The list of its issues, which a higher feature has. */
	issues: ReactNode;
}

export function GoalPage({ goal, restored, issues }: GoalPageProps) {
	const navigate = useNavigate();
	/** The field that the person started with, or null while they read. */
	const [editing, setEditing] = useState<GoalTextField | null>(
		restored ? "outcome" : null,
	);
	const { data, error, refetch } = useQuery(
		documentCommentsQueryOptions(useApiClient(), goal.document),
	);
	const comments = useComments({
		all: data?.items ?? [],
		shownBy: [commentKeys.ofDocument(goal.document)],
	});
	if (editing !== null) {
		return (
			<GoalEditor
				goal={goal}
				restored={restored}
				hasUnsentComments={comments.hasUnsent}
				focus={editing}
				onClose={() => {
					setEditing(null);
					if (restored) {
						void navigate({
							to: "/goals/$number",
							params: { number: goal.number },
							replace: true,
							ignoreBlocker: true,
						});
					}
				}}
			/>
		);
	}
	return (
		<DetailBody
			header={<GoalHeader goal={goal} onEdit={() => setEditing("outcome")} />}
			properties={<GoalProperties goal={goal} />}
			reference={<GoalVersions goal={goal} />}
		>
			<UnsavedChangesGuard isDirty={() => comments.hasUnsent} />
			<DetailLayout>
				<GoalWords
					text={goal.text}
					renderText={(field) => (
						<CommentedGoalText goal={goal} field={field} comments={comments} />
					)}
					onEdit={setEditing}
				>
					{issues}
				</GoalWords>
				{error && !data ? (
					<QueryError
						error={toDisplayableError(error)}
						onRetry={() => void refetch()}
					/>
				) : null}
			</DetailLayout>
		</DetailBody>
	);
}
