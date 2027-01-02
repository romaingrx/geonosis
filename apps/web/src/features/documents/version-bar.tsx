import {
	CommandButton,
	commandId,
	commandSpec,
	useActivateScope,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { useChanges } from "@geonosis/ui/components/changes";
import { Text } from "@geonosis/ui/components/text";
import {
	ChevronDownIcon,
	ChevronUpIcon,
	RestoreIcon,
} from "@geonosis/ui/icons";
import { Label } from "@geonosis/ui/label";
import { Switch } from "@geonosis/ui/switch";
import { useLingui } from "@lingui/react/macro";
import { catalog } from "../../commands/catalog";

const SCOPE = catalog.scope("documents.version", {
	namespace: "documents.version",
	context: "documentVersion",
});

const { restore, nextChange, previousChange } =
	catalog.commands.documentVersion;

const PREVIOUS = commandId(SCOPE, previousChange);
const NEXT = commandId(SCOPE, nextChange);

interface VersionBarProps {
	/** The number of the version that the changes start from. */
	since: number | undefined;
	isHighlighted: boolean;
	onHighlightedChange: (isHighlighted: boolean) => void;
	canRestore: boolean;
	onRestore: () => void;
}

/** Goes from change to change, and brings the words of a version back. */
export function VersionBar({
	since,
	isHighlighted,
	onHighlightedChange,
	canRestore,
	onRestore,
}: VersionBarProps) {
	const { t } = useLingui();
	const { count, position, step } = useChanges();
	const canStep = count > 1;
	useActivateScope(SCOPE);
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, nextChange, {
			icon: ChevronDownIcon,
			enabled: canStep,
			run: () => step(1),
		}),
		commandSpec(SCOPE, previousChange, {
			icon: ChevronUpIcon,
			enabled: canStep,
			run: () => step(-1),
		}),
		commandSpec(SCOPE, restore, {
			icon: RestoreIcon,
			enabled: canRestore,
			run: onRestore,
		}),
	]);
	return (
		<>
			{since === undefined ? (
				<Text as="span" tone="muted">{t`This is the first version.`}</Text>
			) : (
				<Label className="cursor-pointer">
					<Switch
						size="sm"
						checked={isHighlighted}
						onCheckedChange={onHighlightedChange}
					/>
					{t`Changes since version ${since}`}
				</Label>
			)}
			{since !== undefined && isHighlighted ? (
				<div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
					<Text as="span" tone="muted" tabular>
						{count === 0 ? t`No changes` : t`${position} of ${count}`}
					</Text>
					{[PREVIOUS, NEXT].map((id) => (
						<CommandButton
							key={id}
							commandId={id}
							size="icon-sm"
							variant="ghost"
						/>
					))}
				</div>
			) : null}
			<CommandButton commandId={commandId(SCOPE, restore)} size="sm" />
		</>
	);
}
