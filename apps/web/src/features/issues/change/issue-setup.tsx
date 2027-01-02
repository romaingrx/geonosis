import { type IssueSetup, moveSetupMutation } from "@geonosis/logic/issues";
import { Button } from "@geonosis/ui/button";
import { ErrorText } from "@geonosis/ui/forms";
import {
	PropertyGroup,
	PropertyRow,
} from "@geonosis/ui/patterns/property-group";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveErrorText } from "../../../components/save-error-text";
import { useApiClient } from "../../../use-api-client";

/** Which version of the setup its next runs use. */
export function IssueSetupGroup({
	issue,
	setup: { version, newer },
}: {
	issue: number;
	setup: IssueSetup;
}) {
	const { t } = useLingui();
	const { mutate, error, isPending } = useMutation(
		moveSetupMutation(useApiClient(), useQueryClient(), issue),
	);
	return (
		<PropertyGroup title={t`Setup of the agents`}>
			<PropertyRow
				end={
					newer === null ? null : (
						<Button
							variant="outline"
							size="sm"
							disabled={isPending}
							onClick={() => mutate()}
						>
							<Trans>Use version {newer}</Trans>
						</Button>
					)
				}
			>
				<Trans>Version {version}</Trans>
			</PropertyRow>
			{error === null ? null : (
				<li>
					<ErrorText>{saveErrorText(error)}</ErrorText>
				</li>
			)}
		</PropertyGroup>
	);
}
