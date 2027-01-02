import { commentTextSchema } from "@geonosis/logic/comments";
import { Button } from "@geonosis/ui/button";
import { ErrorText, Form, MarkdownField, useZodForm } from "@geonosis/ui/forms";
import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { saveErrorText } from "../../components/save-error-text";

interface CommentComposerProps {
	/** Names the form for a screen reader. */
	name: string;
	/** Says what to write. */
	label: string;
	text: string | null;
	isSent: boolean;
	error: Error | null;
	onWrite: (text: string | null) => void;
	/** `action` is the value of the button that sends it. */
	onSend: (text: string, action: string | null) => void;
	onClose: () => void;
	/** The buttons that send it. */
	children: ReactNode;
}

/** The box for a comment or a reply. The page asks before it drops what is unsent. */
export function CommentComposer({
	name,
	label,
	text: draft,
	isSent,
	error,
	onWrite,
	onSend,
	onClose,
	children,
}: CommentComposerProps) {
	const form = useZodForm(commentTextSchema, { text: draft });
	return (
		<Form {...form} navigationGuard={false}>
			<form
				noValidate
				aria-label={name}
				className="flex flex-col gap-2 md:markdown-small"
				onSubmit={(event) => {
					const action =
						event.nativeEvent.submitter?.getAttribute("value") ?? null;
					void form.handleSubmit(({ text }) => onSend(text, action))(event);
				}}
			>
				<MarkdownField<{ text: string | null }>
					name="text"
					label={label}
					hideLabel
					placeholder={label}
					compact
					// oxlint-disable-next-line jsx-a11y/no-autofocus -- The form opens to write in it.
					autoFocus
					readOnly={isSent}
					onValueChange={onWrite}
				/>
				{error === null ? null : <ErrorText>{saveErrorText(error)}</ErrorText>}
				<div className="flex flex-wrap gap-2">
					{children}
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={isSent}
						focusableWhenDisabled
						onClick={onClose}
					>
						<Trans>Cancel</Trans>
					</Button>
				</div>
			</form>
		</Form>
	);
}
