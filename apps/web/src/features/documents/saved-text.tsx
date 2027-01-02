import { isTransientError } from "@geonosis/logic/errors";
import { Button } from "@geonosis/ui/button";
import { EditRegion } from "@geonosis/ui/components/edit-region";
import {
	LazyMarkdownEditor,
	MarkdownView,
} from "@geonosis/ui/components/markdown";
import { SaveStatus } from "@geonosis/ui/components/save-status";
import { TextDiff } from "@geonosis/ui/components/text-diff";
import { UnsavedChangesGuard } from "@geonosis/ui/forms";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { type ReactNode, useState } from "react";
import { saveErrorText } from "../../components/save-error-text";
import { NewerVersion } from "./newer-version";
import type { SavedTextState } from "./use-saved-text";

interface SavedTextProps {
	document: string;
	newest: { number: number; text: string };
	state: SavedTextState;
	/** Names the text for a screen reader. */
	label: string;
	/** Invites to write while there is no text. */
	placeholder: string;
	/** Shows the text while nobody edits it, also an empty one. */
	renderWords: (shown: Pick<SavedTextState, "words" | "version">) => ReactNode;
	/** Starts to edit a text from the keyboard. */
	editButton: ReactNode;
	isEditing: boolean;
	onEdit: () => void;
	onDone: () => void;
}

/** The text takes the focus when the control that had it is gone. */
const takeLostFocus = (text: HTMLElement | null) => {
	if (document.activeElement === document.body) text?.focus();
};

const reasonOf = (error: unknown) =>
	isTransientError(error)
		? t`This page keeps trying. Leave it open.`
		: saveErrorText(error);

/** A Markdown text that a person edits in place, without a button to save. */
export function SavedText({
	document,
	newest,
	state,
	label,
	placeholder,
	renderWords,
	editButton,
	isEditing,
	onEdit,
	onDone,
}: SavedTextProps) {
	const { words, status, error, isOutdated } = state;
	// The status stays after the text closes, so a person hears that it was saved.
	const [wasOpened, setWasOpened] = useState(isEditing);
	if (isEditing && !wasOpened) setWasOpened(true);
	return (
		<section aria-label={label} className="flex flex-col gap-2">
			<UnsavedChangesGuard
				isDirty={() => isOutdated || status !== "saved"}
				trySave={state.saveNow}
				onDiscard={state.discard}
			/>
			{isOutdated ? (
				<NewerVersion
					document={document}
					number={newest.number}
					onContinue={state.followNewest}
				>
					<TextDiff before={state.read} after={newest.text} />
				</NewerVersion>
			) : null}
			{isEditing ? (
				<LazyMarkdownEditor
					value={words === "" ? null : words}
					onChange={(next) => state.write(next ?? "")}
					onBlur={() => void state.saveNow()}
					placeholder={placeholder}
					// oxlint-disable-next-line jsx-a11y/no-autofocus -- the person just asked to write here.
					autoFocus
					attributes={{ "aria-label": label, "aria-multiline": "true" }}
					fallback={<MarkdownView source={words} />}
					className="[&_.ProseMirror]:min-h-20"
				/>
			) : (
				<div
					ref={wasOpened ? takeLostFocus : undefined}
					tabIndex={-1}
					className="outline-none"
				>
					{words === "" ? (
						<>
							<Button
								type="button"
								variant="ghost"
								className="-ml-3 w-fit px-3 text-muted-foreground"
								onClick={onEdit}
							>
								{placeholder}
							</Button>
							{renderWords(state)}
						</>
					) : (
						<EditRegion onEdit={onEdit}>{renderWords(state)}</EditRegion>
					)}
				</div>
			)}
			<div className="flex min-h-7 items-center gap-3">
				{isEditing ? (
					<Button type="button" variant="outline" size="sm" onClick={onDone}>
						<Trans>Done</Trans>
					</Button>
				) : words === "" ? null : (
					editButton
				)}
				{wasOpened || status !== "saved" ? (
					<SaveStatus
						status={status}
						reason={error === null ? undefined : reasonOf(error)}
					/>
				) : null}
			</div>
		</section>
	);
}
