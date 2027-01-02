import {
	type ReadVersions,
	saveVersionMutation,
} from "@geonosis/logic/documents";
import {
	type Description,
	type Issue,
	issueKeys,
} from "@geonosis/logic/issues";
import { InlineMarkdown, MarkdownView } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { TextDiff } from "@geonosis/ui/components/text-diff";
import { ErrorText } from "@geonosis/ui/forms";
import { textVariants } from "@geonosis/ui/lib/typography";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { saveErrorText } from "../../../components/save-error-text";
import { useApiClient } from "../../../use-api-client";
import { VersionHeader, VersionPage } from "../../documents/embeds";
import { IssueProperties } from "../change/issue-properties";
import { DescriptionVersions } from "./description-versions";

interface DescriptionVersionPageProps extends ReadVersions<"description"> {
	issue: Issue;
	description: Description;
}

export function DescriptionVersionPage({
	issue,
	description,
	version,
	other,
}: DescriptionVersionPageProps) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const { mutate, isPending, error } = useMutation(
		saveVersionMutation(
			useApiClient(),
			useQueryClient(),
			description.document,
			[issueKeys.change(issue.number)],
		),
	);
	const { number } = version.info;
	const toIssue = () =>
		void navigate({ to: "/issues/$number", params: { number: issue.number } });
	const restore = () => {
		mutate(
			{ read: description.number, content: version.content },
			{ onSuccess: toIssue },
		);
	};
	return (
		<VersionPage
			document={description.document}
			version={version}
			other={other}
			header={
				<>
					<VersionHeader
						title={<InlineMarkdown source={issue.title} />}
						version={version.info}
						isNewest={number === description.number}
						onBack={toIssue}
						onRestore={restore}
						isRestoring={isPending}
					/>
					{error === null ? null : (
						<ErrorText>{saveErrorText(error)}</ErrorText>
					)}
				</>
			}
			properties={<IssueProperties issue={issue} change={undefined} />}
			reference={
				<DescriptionVersions issue={issue.number} description={description} />
			}
			onCompare={(since) =>
				void navigate({
					to: "/issues/$number/description/versions/$version",
					params: { number: issue.number, version: number },
					search: { since },
				})
			}
			renderWords={({ text }) =>
				text === "" ? (
					<Text as="p" tone="muted">{t`This version is empty.`}</Text>
				) : (
					<MarkdownView source={text} />
				)
			}
			renderComparison={(before, after) => (
				<TextDiff
					before={before.text}
					after={after.text}
					className={textVariants({ leading: "prose" })}
				/>
			)}
		/>
	);
}
