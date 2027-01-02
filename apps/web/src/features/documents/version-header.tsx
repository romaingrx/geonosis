import type { VersionInfo } from "@geonosis/logic/documents";
import {
	CommandButton,
	commandId,
	commandSpec,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { Text } from "@geonosis/ui/components/text";
import { RestoreIcon } from "@geonosis/ui/icons";
import { DetailHeader } from "@geonosis/ui/patterns/detail-layout";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { catalog } from "../../commands/catalog";
import { useDetailCommands } from "../../commands/use-detail-commands";
import { VersionMeta } from "./versions-list";

const SCOPE = catalog.scope("documents.version", {
	namespace: "documents.version",
	context: "documentVersion",
});

const { restore } = catalog.commands.documentVersion;

interface VersionHeaderProps {
	title: ReactNode;
	version: VersionInfo;
	isNewest: boolean;
	/** Goes to the newest version. */
	onBack: () => void;
	/** Brings the words of this version back. */
	onRestore: () => void;
	isRestoring?: boolean;
}

/** A version cannot change, so its page has no way to edit it. */
export function VersionHeader({
	title,
	version,
	isNewest,
	onBack,
	onRestore,
	isRestoring = false,
}: VersionHeaderProps) {
	const { t } = useLingui();
	useDetailCommands(SCOPE, { back: onBack });
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, restore, {
			icon: RestoreIcon,
			enabled: !isNewest && !isRestoring,
			run: onRestore,
		}),
	]);
	return (
		<DetailHeader
			title={title}
			meta={
				<div className="flex flex-col gap-1">
					<VersionMeta version={version} />
					<Text as="p" size="caption" tone="muted">
						{isNewest
							? t`This is the newest version.`
							: t`This is an older version, so you can only read it.`}
					</Text>
				</div>
			}
			action={<CommandButton commandId={commandId(SCOPE, restore)} size="sm" />}
		/>
	);
}
