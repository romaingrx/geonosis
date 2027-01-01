import { versionsQueryOptions } from "@geonosis/logic/documents";
import {
	Alert,
	AlertAction,
	AlertDescription,
	AlertTitle,
} from "@geonosis/ui/alert";
import { Button } from "@geonosis/ui/button";
import { AlertIcon } from "@geonosis/ui/icons";
import { Trans } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useApiClient } from "../../use-api-client";

interface NewerVersionProps {
	document: string;
	number: number;
	/** The words of the person then follow the newer version. */
	onContinue: () => void;
	/** What the newer version changed. */
	children: ReactNode;
}

/** Somebody saved a version while a person was writing. */
export function NewerVersion({
	document,
	number,
	onContinue,
	children,
}: NewerVersionProps) {
	const { data } = useSuspenseQuery(
		versionsQueryOptions(useApiClient(), document),
	);
	const by = data.items.find((version) => version.number === number)?.by;
	return (
		<div className="flex flex-col gap-4">
			<Alert>
				<AlertIcon />
				<AlertTitle>
					{by === undefined ? (
						<Trans>Version {number} is new</Trans>
					) : (
						<Trans>
							{by} saved version {number}
						</Trans>
					)}
				</AlertTitle>
				<AlertDescription>
					<Trans>
						Your words are still here. Read what changed below. If you save,
						yours replace it.
					</Trans>
				</AlertDescription>
				<AlertAction>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={onContinue}
					>
						<Trans>Continue with my words</Trans>
					</Button>
				</AlertAction>
			</Alert>
			{children}
		</div>
	);
}
