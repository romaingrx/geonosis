import { TruncatedText } from "../../value/truncated-text";
import { Text } from "../text";

export function ConfirmSubject({
	subject,
}: {
	subject: string | null | undefined;
}) {
	if (subject === undefined) return null;
	return (
		<Text
			as="div"
			size="inherit"
			weight="medium"
			data-slot="confirm-subject"
			className="rounded-md border bg-muted/50 px-3 py-2 text-foreground"
		>
			<TruncatedText text={subject} className="block" />
		</Text>
	);
}
