import type { ReactNode } from "react";
import { AlertDialogDescription } from "../../ui/alert-dialog";
import { ConfirmSubject } from "./confirm-subject";

/** The subject sits in the description, so a screen reader reads it
 *  when the dialog opens. */
export function ConfirmDescription({
	subject,
	description,
}: {
	subject?: string | null;
	description?: ReactNode;
}) {
	if (subject === undefined && !description) return null;
	return (
		<AlertDialogDescription render={<div />} className="flex flex-col gap-2">
			<ConfirmSubject subject={subject} />
			{description}
		</AlertDialogDescription>
	);
}
