import type { ReactNode } from "react";
import type { FieldPathByValue, FieldValues } from "react-hook-form";
import {
	LazyMarkdownEditor,
	type MarkdownEditorProps,
} from "../components/markdown";
import { cn } from "../lib/utils";
import { EDITOR_FIELD_CLASS, editorAttributes } from "./editor-control";
import type { FormControlSlotProps } from "./form-field";
import { LabeledField } from "./labeled-field";

export interface MarkdownFieldProps<TValues extends FieldValues = FieldValues> {
	name: FieldPathByValue<TValues, string | null | undefined>;
	label: ReactNode;
	/** See `LabeledField`. */
	hideLabel?: boolean;
	description?: ReactNode;
	placeholder?: string;
	autoFocus?: boolean;
	onFocus?: MarkdownEditorProps["onFocus"];
	/** For a draft that outlives the form. */
	onValueChange?: NonNullable<MarkdownEditorProps["onChange"]>;
	readOnly?: boolean;
	/** The field shows one line until it has the focus or a
	 *  text, as a comment box does. */
	compact?: boolean;
	/** The text has no box around it. Use it where the surface around the field is the frame. */
	bare?: boolean;
}

/** The rich-text sibling of `TextareaField`: it stores Markdown, and a blank is `null`. */
export function MarkdownField<TValues extends FieldValues = FieldValues>({
	name,
	label,
	hideLabel,
	description,
	placeholder,
	autoFocus,
	onFocus,
	onValueChange,
	readOnly,
	compact = false,
	bare = false,
}: MarkdownFieldProps<TValues>) {
	return (
		<LabeledField<TValues>
			name={name}
			label={label}
			hideLabel={hideLabel}
			description={description}
			render={(field) => (
				<MarkdownControl
					value={field.value ?? null}
					onChange={(value) => {
						field.onChange(value);
						onValueChange?.(value);
					}}
					onBlur={field.onBlur}
					ref={field.ref}
					placeholder={placeholder}
					// oxlint-disable-next-line jsx-a11y/no-autofocus -- the caller says why.
					autoFocus={autoFocus}
					onFocus={onFocus}
					readOnly={readOnly}
					compact={compact}
					bare={bare}
				/>
			)}
		/>
	);
}

/** An empty field without the focus folds to one line. TipTap marks an empty
 *  document with `is-editor-empty`. It folds after a delay: else a control
 *  below it moves away between the press and the release of a click. */
const COMPACT_CLASS = cn(
	"flex flex-col gap-2",
	"[&:not(:focus-within):has(.is-editor-empty)_.ProseMirror]:min-h-0",
	"[&:not(:focus-within)_.ProseMirror]:[transition:min-height_0s_.3s]",
);

/** A bare field shows its error state on the text, as it has no border. */
const BARE_FIELD_CLASS = "w-full has-aria-invalid:text-destructive";

interface MarkdownControlProps extends FormControlSlotProps {
	value: MarkdownEditorProps["value"];
	onChange: NonNullable<MarkdownEditorProps["onChange"]>;
	onBlur: () => void;
	ref: MarkdownEditorProps["ref"];
	placeholder?: string;
	autoFocus?: boolean;
	onFocus?: MarkdownEditorProps["onFocus"];
	readOnly?: boolean;
	compact: boolean;
	bare: boolean;
}

function MarkdownControl({
	value,
	onChange,
	onBlur,
	ref,
	placeholder,
	autoFocus,
	onFocus,
	readOnly,
	compact,
	bare,
	...slot
}: MarkdownControlProps) {
	const frame = bare ? BARE_FIELD_CLASS : EDITOR_FIELD_CLASS;
	const editor = (
		<LazyMarkdownEditor
			fallback={
				<div className={cn(frame, compact || bare ? "h-10" : "h-36")} />
			}
			value={value}
			onChange={onChange}
			onBlur={onBlur}
			ref={ref}
			placeholder={placeholder}
			// oxlint-disable-next-line jsx-a11y/no-autofocus -- the caller says why.
			autoFocus={autoFocus}
			onFocus={onFocus}
			readOnly={readOnly}
			attributes={editorAttributes(slot)}
			className={cn(
				frame,
				"[&_.ProseMirror]:min-h-32",
				compact && "[&_.ProseMirror]:min-h-20",
				bare && "[&_.ProseMirror]:min-h-10",
			)}
		/>
	);
	if (!compact) return editor;
	return (
		<div data-slot="markdown-compact" className={COMPACT_CLASS}>
			{editor}
		</div>
	);
}
