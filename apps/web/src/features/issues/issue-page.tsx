import type { Client } from "@geonosis/api/client";
import { toDisplayableError } from "@geonosis/logic/errors";
import { type Issue, issueChangeQueryOptions } from "@geonosis/logic/issues";
import { DetailBody, DetailLayout } from "@geonosis/ui/patterns/detail-layout";
import { SectionsSkeleton } from "@geonosis/ui/patterns/loading";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useQuery } from "@tanstack/react-query";
import { IssueChange } from "./change/issue-change";
import { IssueFacts } from "./change/issue-facts";
import { IssueProperties } from "./change/issue-properties";
import { useComments } from "./comments/use-comments";
import { IssueHistory } from "./history/issue-history";
import { IssueDetail } from "./issue-detail";

interface IssuePageProps {
	client: Client;
	issue: Issue;
}

/** The change and the history load and fail on their own. */
export function IssuePage({ client, issue }: IssuePageProps) {
	const { data, error, isPending, refetch } = useQuery(
		issueChangeQueryOptions(client, issue.number),
	);
	const comments = useComments({
		client,
		issue: issue.number,
		open: data?.comments ?? [],
	});
	return (
		<DetailBody
			header={<IssueDetail issue={issue} />}
			facts={<IssueFacts issue={issue} change={data} isLoading={isPending} />}
			properties={<IssueProperties issue={issue} change={data} />}
		>
			<DetailLayout>
				{data ? (
					<IssueChange
						client={client}
						issue={issue}
						change={data}
						comments={comments}
					/>
				) : error ? (
					<QueryError
						error={toDisplayableError(error)}
						onRetry={() => void refetch()}
					/>
				) : (
					<SectionsSkeleton sections={3} />
				)}
				<IssueHistory
					client={client}
					number={issue.number}
					change={data}
					comments={comments}
				/>
			</DetailLayout>
		</DetailBody>
	);
}
