import {
	type ReadVersions,
	saveVersionMutation,
} from "@geonosis/logic/documents";
import { type Description, issueKeys } from "@geonosis/logic/issues";
import { MarkdownDiff, MarkdownView } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useApiClient } from "../../../use-api-client";
import { VersionWindow } from "../../documents/embeds";
import { DescriptionVersions } from "./description-versions";

interface DescriptionVersionWindowProps extends ReadVersions<"description"> {
	issue: number;
	description: Description;
}

export function DescriptionVersionWindow({
	issue,
	description,
	version,
	before,
}: DescriptionVersionWindowProps) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const { mutate, isPending, error } = useMutation(
		saveVersionMutation(
			useApiClient(),
			useQueryClient(),
			description.document,
			[issueKeys.change(issue)],
		),
	);
	const { number } = version.info;
	const toIssue = () =>
		void navigate({ to: "/issues/$number", params: { number: issue } });
	return (
		<VersionWindow
			title={t`History of the description of issue ${issue}`}
			version={version}
			before={before}
			newest={description.number}
			list={
				<DescriptionVersions
					issue={issue}
					description={description}
					selected={number}
				/>
			}
			onClose={toIssue}
			onRestore={() =>
				mutate(
					{ read: description.number, content: version.content },
					{ onSuccess: toIssue },
				)
			}
			isRestoring={isPending}
			error={error}
			renderWords={({ text }) =>
				text === "" ? (
					<Text as="p" tone="muted">{t`This version is empty.`}</Text>
				) : (
					<MarkdownView source={text} />
				)
			}
			renderChanges={(old, { text }) => (
				<MarkdownDiff before={old.text} after={text} />
			)}
		/>
	);
}
