import type { Goal } from "@geonosis/logic/goals";
import { EditRegion } from "@geonosis/ui/components/edit-region";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { DetailHeader } from "@geonosis/ui/patterns/detail-layout";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { RecordMeta } from "../../components/record-meta";
import { useGoalCommands } from "./goal-commands";
import { NewIssueDialog } from "./new-issue-dialog";

interface GoalHeaderProps {
	goal: Goal;
	onEdit: () => void;
}

export function GoalHeader({ goal, onEdit }: GoalHeaderProps) {
	const navigate = useNavigate();
	const [isOpen, setIsOpen] = useState(false);
	useGoalCommands({
		onEdit,
		onNewIssue: () => setIsOpen(true),
		onBack: () => void navigate({ to: "/issues" }),
	});
	return (
		<>
			<DetailHeader
				title={
					<EditRegion onEdit={onEdit} render={<span />} className="block">
						<InlineMarkdown source={goal.text.outcome} />
					</EditRegion>
				}
				meta={<RecordMeta record={goal} />}
			/>
			<NewIssueDialog goal={goal} open={isOpen} onOpenChange={setIsOpen} />
		</>
	);
}
