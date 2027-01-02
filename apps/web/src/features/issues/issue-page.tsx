import { toDisplayableError } from "@geonosis/logic/errors";
import {
	type Issue,
	issueChangeQueryOptions,
	issueKeys,
} from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { UnsavedChangesGuard } from "@geonosis/ui/forms";
import {
	DetailBody,
	DetailHeader,
	DetailLayout,
} from "@geonosis/ui/patterns/detail-layout";
import { SectionsSkeleton } from "@geonosis/ui/patterns/loading";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { RecordMeta } from "../../components/record-meta";
import { useApiClient } from "../../use-api-client";
import { useComments } from "../comments/embeds";
import { IssueChange } from "./change/issue-change";
import { IssueCost } from "./change/issue-cost";
import { IssueGoal } from "./change/issue-goal";
import { IssueProof } from "./change/issue-proof";
import { IssueSetupGroup } from "./change/issue-setup";
import { IssueStatus } from "./change/issue-status";
import { DescriptionVersions } from "./description/description-versions";
import { IssueDescription } from "./description/issue-description";
import { IssueHistory } from "./history/issue-history";
import { useIssueCommands } from "./issue-commands";

interface IssuePageProps {
	issue: Issue;
	onBack: () => void;
}

/** The change and the history load and fail on their own. */
export function IssuePage({ issue, onBack }: IssuePageProps) {
	const client = useApiClient();
	const { data, error, isPending, refetch } = useQuery(
		issueChangeQueryOptions(client, issue.number),
	);
	const comments = {
		...useComments({
			all: data?.comments ?? [],
			shownBy: [issueKeys.detail(issue.number)],
		}),
		issue: issue.number,
	};
	const [isEditing, setIsEditing] = useState(false);
	useIssueCommands({
		canEdit: data !== undefined,
		isEditing,
		onEditingChange: setIsEditing,
		onBack,
	});
	return (
		<DetailBody
			header={
				<DetailHeader
					title={<InlineMarkdown source={issue.title} />}
					meta={<RecordMeta record={issue} />}
				/>
			}
			facts={
				issue.goal === null ? null : (
					<IssueGoal number={issue.goal} change={data} isLoading={isPending} />
				)
			}
			properties={
				<IssueStatus issue={issue} change={data} isLoading={isPending} />
			}
			reference={
				data ? (
					<div className="flex flex-col gap-8">
						<IssueProof change={data} />
						<IssueCost runs={data.runs} />
						{data.setup === null ? null : (
							<IssueSetupGroup issue={issue.number} setup={data.setup} />
						)}
						<DescriptionVersions
							issue={issue.number}
							description={data.description}
						/>
					</div>
				) : null
			}
		>
			<UnsavedChangesGuard isDirty={() => comments.hasUnsent} />
			<DetailLayout>
				{data ? (
					<IssueChange
						issue={issue}
						change={data}
						comments={comments}
						description={
							<IssueDescription
								issue={issue.number}
								description={data.description}
								comments={comments}
								isEditing={isEditing}
								onEditingChange={setIsEditing}
							/>
						}
					/>
				) : error ? (
					<QueryError
						error={toDisplayableError(error)}
						onRetry={() => void refetch()}
					/>
				) : (
					<SectionsSkeleton sections={3} />
				)}
				<IssueHistory number={issue.number} change={data} comments={comments} />
			</DetailLayout>
		</DetailBody>
	);
}
