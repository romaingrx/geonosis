import { useId, useState } from "react";
import { Input } from "../../ui/input";
import { Text } from "../text";

export interface ParsedInputProps<T> {
	value: T | null;
	format: (value: T) => string;
	/** `null` when the text is not a valid value. */
	parse: (text: string) => T | null;
	/** Called on Enter, and on blur after an edit. */
	onCommit: (value: T) => void;
	/** Shown when the text does not parse. */
	hint: string;
	placeholder: string;
	inputMode?: "numeric";
	"aria-label": string;
}

/** A text field that commits a parsed value and keeps an invalid draft. */
export function ParsedInput<T>({
	value,
	format,
	parse,
	onCommit,
	hint,
	placeholder,
	inputMode,
	"aria-label": ariaLabel,
}: ParsedInputProps<T>) {
	const shown = value === null ? "" : format(value);
	const [draft, setDraft] = useState<string | null>(null);
	const [draftShown, setDraftShown] = useState(shown);
	if (draftShown !== shown) {
		setDraftShown(shown);
		setDraft(null);
	}
	const hintId = useId();
	const invalid =
		draft !== null && draft.trim() !== "" && parse(draft) === null;

	function commit(text: string) {
		const parsed = parse(text);
		if (parsed === null) {
			if (text.trim() === "") setDraft(null);
			return;
		}
		setDraft(null);
		onCommit(parsed);
	}

	return (
		<div className="w-full">
			<Input
				type="text"
				inputMode={inputMode}
				autoComplete="off"
				aria-label={ariaLabel}
				placeholder={placeholder}
				value={draft ?? shown}
				aria-invalid={invalid || undefined}
				aria-describedby={invalid ? hintId : undefined}
				onChange={(event) => setDraft(event.target.value)}
				onBlur={(event) => {
					if (draft !== null) commit(event.target.value);
				}}
				onKeyDown={(event) => {
					if (event.key === "Enter") {
						event.preventDefault();
						commit(event.currentTarget.value);
					} else if (event.key === "Escape" && draft !== null) {
						event.stopPropagation();
						setDraft(null);
					}
				}}
			/>
			{invalid ? (
				<Text
					as="p"
					id={hintId}
					size="caption"
					className="mt-1.5 text-destructive"
				>
					{hint}
				</Text>
			) : null}
		</div>
	);
}
