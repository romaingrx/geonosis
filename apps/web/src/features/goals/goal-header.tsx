import type { Goal } from "@geonosis/logic/goals";
import {
	CommandButton,
	commandId,
	commandSpec,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { EditRegion } from "@geonosis/ui/components/edit-region";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { CreateIcon, EditIcon } from "@geonosis/ui/icons";
import { DetailHeader } from "@geonosis/ui/patterns/detail-layout";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { catalog } from "../../commands/catalog";
import { useDetailCommands } from "../../commands/use-detail-commands";
import { NewIssueDialog } from "./new-issue-dialog";

const SCOPE = catalog.scope("goals.detail", {
	namespace: "goals.detail",
	context: "goalDetail",
});

const { edit, newIssue } = catalog.commands.goalDetail;

interface GoalHeaderProps {
	goal: Goal;
	onEdit: () => void;
}

export function GoalHeader({ goal, onEdit }: GoalHeaderProps) {
	const navigate = useNavigate();
	const [isOpen, setIsOpen] = useState(false);
	useDetailCommands(SCOPE, { back: () => void navigate({ to: "/issues" }) });
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, edit, { icon: EditIcon, run: onEdit }),
		commandSpec(SCOPE, newIssue, {
			icon: CreateIcon,
			run: () => setIsOpen(true),
		}),
	]);
	return (
		<>
			<DetailHeader
				title={
					<EditRegion onEdit={onEdit} render={<span />} className="block">
						<InlineMarkdown source={goal.text.outcome} />
					</EditRegion>
				}
				action={
					<div className="flex items-center gap-1.5">
						<CommandButton
							commandId={commandId(SCOPE, edit)}
							size="sm"
							variant="outline"
						/>
						<CommandButton commandId={commandId(SCOPE, newIssue)} size="sm" />
					</div>
				}
			/>
			<NewIssueDialog goal={goal} open={isOpen} onOpenChange={setIsOpen} />
		</>
	);
}
