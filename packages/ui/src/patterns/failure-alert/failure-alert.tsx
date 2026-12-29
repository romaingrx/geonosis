import type { ReactNode } from "react";
import { AlertIcon } from "../../icons";
import {
	Alert,
	AlertAction,
	AlertDescription,
	AlertTitle,
} from "../../ui/alert";

interface FailureAlertProps {
	title: ReactNode;
	/** One sentence that tells why the work failed. */
	reason: ReactNode;
	/** Why the last fix failed. */
	error?: ReactNode;
	actions?: ReactNode;
}

/** A failure on the page of its record: the reason on the left, and a
 *  button for each fix on the right. */
export function FailureAlert({
	title,
	reason,
	error,
	actions,
}: FailureAlertProps) {
	return (
		<Alert variant="destructive">
			<AlertIcon />
			<AlertTitle>{title}</AlertTitle>
			<AlertDescription>
				<p className="wrap-anywhere text-foreground">{reason}</p>
				{error !== undefined && (
					<p className="wrap-anywhere text-destructive">{error}</p>
				)}
			</AlertDescription>
			{actions !== undefined && <AlertAction>{actions}</AlertAction>}
		</Alert>
	);
}
