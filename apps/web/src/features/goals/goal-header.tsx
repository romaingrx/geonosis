import type { Client } from "@geonosis/api/client";
import type { Goal } from "@geonosis/logic/goals";
import {
	CommandButton,
	commandId,
	commandSpec,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { CreateIcon } from "@geonosis/ui/icons";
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

const { newIssue } = catalog.commands.goalDetail;

export function GoalHeader({ client, goal }: { client: Client; goal: Goal }) {
	const navigate = useNavigate();
	const [isOpen, setIsOpen] = useState(false);
	useDetailCommands(SCOPE, { back: () => void navigate({ to: "/issues" }) });
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, newIssue, {
			icon: CreateIcon,
			run: () => setIsOpen(true),
		}),
	]);
	return (
		<>
			<DetailHeader
				title={<InlineMarkdown source={goal.text.outcome} />}
				action={
					<CommandButton commandId={commandId(SCOPE, newIssue)} size="sm" />
				}
			/>
			<NewIssueDialog
				client={client}
				goal={goal}
				open={isOpen}
				onOpenChange={setIsOpen}
			/>
		</>
	);
}
