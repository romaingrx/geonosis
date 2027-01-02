import type { Goal, GoalText } from "@geonosis/logic/goals";
import { DetailBody, DetailLayout } from "@geonosis/ui/patterns/detail-layout";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { GoalEditor } from "./goal-editor";
import type { GoalTextField } from "./goal-fields";
import { GoalHeader } from "./goal-header";
import { GoalProperties } from "./goal-properties";
import { GoalVersions } from "./goal-versions";
import { GoalWords } from "./goal-words";

interface GoalPageProps {
	goal: Goal;
	/** The words of an older version, for a person who restores it. */
	restored?: GoalText;
}

export function GoalPage({ goal, restored }: GoalPageProps) {
	const navigate = useNavigate();
	/** The field that the person started with, or null while they read. */
	const [editing, setEditing] = useState<GoalTextField | null>(
		restored ? "outcome" : null,
	);
	if (editing !== null) {
		return (
			<GoalEditor
				goal={goal}
				restored={restored}
				focus={editing}
				onClose={() => {
					setEditing(null);
					if (restored) {
						void navigate({
							to: "/goals/$number",
							params: { number: goal.number },
							replace: true,
							ignoreBlocker: true,
						});
					}
				}}
			/>
		);
	}
	return (
		<DetailBody
			header={<GoalHeader goal={goal} onEdit={() => setEditing("outcome")} />}
			properties={<GoalProperties goal={goal} horizon={goal.text.horizon} />}
			reference={<GoalVersions goal={goal} />}
		>
			<DetailLayout>
				<GoalWords text={goal.text} onEdit={setEditing} />
			</DetailLayout>
		</DetailBody>
	);
}
