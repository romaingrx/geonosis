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
import { useApiClient } from "../../use-api-client";
import { useComments } from "../comments/embeds";
import { IssueChange } from "./change/issue-change";
import { IssueFacts } from "./change/issue-facts";
import { IssueProperties } from "./change/issue-properties";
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
			header={<DetailHeader title={<InlineMarkdown source={issue.title} />} />}
			facts={<IssueFacts issue={issue} change={data} isLoading={isPending} />}
			properties={<IssueProperties issue={issue} change={data} />}
			reference={
				data ? (
					<DescriptionVersions
						issue={issue.number}
						description={data.description}
					/>
				) : null
			}
		>
			<UnsavedChangesGuard isDirty={() => comments.hasUnsent} />
			<DetailLayout>
				{data ? (
					<>
						<IssueDescription
							issue={issue.number}
							description={data.description}
							comments={comments}
							isEditing={isEditing}
							onEditingChange={setIsEditing}
						/>
						<IssueChange issue={issue} change={data} comments={comments} />
					</>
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
