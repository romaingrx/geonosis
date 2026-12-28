import { t } from "@lingui/core/macro";
import {
	type ElementType,
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useId,
	useRef,
	useState,
} from "react";
import { fieldTextClass, textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Textarea } from "../../ui/textarea";
import { useInlineCommit } from "./use-inline-commit";

type EditorElement = HTMLInputElement | HTMLTextAreaElement;

export interface InlineEditProps {
	value: string;
	onSave: (next: string) => Promise<void>;
	validate?: (next: string) => string | undefined;
	disabled?: boolean;
	multiline?: boolean;
	as?: ElementType;
	displayClassName?: string;
	editorClassName?: string;
	placeholder?: string;
	hint?: ReactNode;
	ariaLabel: string;
	/** Additional className on the interactive wrapper in both modes. */
	className?: string;
	/** Controls edit mode, so a command elsewhere can start an edit. */
	editing?: boolean;
	onEditingChange?: (editing: boolean) => void;
}

/**
 * Click-to-edit text field. Display mode renders plain text; clicking
 * (when editable) swaps to an input / textarea focused and selected.
 *
 * Keyboard contract:
 *   - Enter (single-line): blur → save.
 *   - ⌘↩ / Ctrl+↩ (multiline): blur → save.
 *   - Escape: reverts and leaves the edit. It goes no further, so a sheet
 *     around the field stays open.
 *   - Blur: save if dirty + valid; otherwise exit edit mode.
 *   - A key that ends the edit gives the focus back to the text.
 *
 * Permission gating is handled by `disabled` — when true the component
 * renders display mode only, with no hover affordance and no click-to-edit.
 */
export function InlineEdit({
	value,
	onSave,
	validate,
	disabled = false,
	multiline = false,
	as,
	displayClassName,
	editorClassName,
	placeholder,
	hint,
	ariaLabel,
	className,
	editing,
	onEditingChange,
}: InlineEditProps) {
	const [isEditing, setIsEditing] = useEditing(editing, onEditingChange);
	const [draft, setDraft] = useState(value);
	const {
		error,
		setError,
		saving: isSaving,
		commit: save,
	} = useInlineCommit(onSave, validate);
	const cancelOnBlurRef = useRef(false);
	const inputRef = useRef<EditorElement | null>(null);
	const endedByKeyRef = useRef(false);
	const attachDisplay = useCallback((display: HTMLElement | null) => {
		if (display === null || !endedByKeyRef.current) return;
		endedByKeyRef.current = false;
		if (document.activeElement === document.body) display.focus();
	}, []);
	const attachInput = useCallback((input: EditorElement | null) => {
		inputRef.current = input;
		input?.focus();
		input?.select();
	}, []);

	// Each edit starts from the current value, also when the caller
	// starts it through `editing`.
	const [editedBefore, setEditedBefore] = useState(isEditing);
	if (isEditing !== editedBefore) {
		setEditedBefore(isEditing);
		if (isEditing) {
			setDraft(value);
			setError(undefined);
		}
	}

	function startEdit() {
		if (disabled || isEditing) return;
		setIsEditing(true);
	}

	function exitEdit() {
		setIsEditing(false);
		setError(undefined);
	}

	async function commit(next: string) {
		if (next === value) {
			exitEdit();
			return;
		}
		const result = await save(next);
		if (result === "saved") exitEdit();
		else if (result === "refused" && document.activeElement === document.body)
			inputRef.current?.focus();
	}

	function handleKeyDown(
		event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
	) {
		if (event.key === "Escape") {
			event.stopPropagation();
			cancelOnBlurRef.current = true;
			endedByKeyRef.current = true;
			event.currentTarget.blur();
			return;
		}
		if (event.key === "Enter") {
			if (multiline) {
				if (event.metaKey || event.ctrlKey) {
					event.preventDefault();
					endedByKeyRef.current = true;
					event.currentTarget.blur();
				}
				return;
			}
			event.preventDefault();
			endedByKeyRef.current = true;
			event.currentTarget.blur();
		}
	}

	function handleBlur() {
		if (cancelOnBlurRef.current) {
			cancelOnBlurRef.current = false;
			exitEdit();
			return;
		}
		void commit(draft);
	}

	if (isEditing) {
		return (
			<InlineEditor
				multiline={multiline}
				draft={draft}
				error={error}
				hint={hint}
				ariaLabel={ariaLabel}
				placeholder={placeholder}
				isSaving={isSaving}
				editorClassName={editorClassName}
				className={className}
				inputRef={attachInput}
				onDraftChange={(next) => {
					setDraft(next);
					if (error) setError(undefined);
				}}
				onKeyDown={handleKeyDown}
				onBlur={handleBlur}
			/>
		);
	}

	const DisplayTag: ElementType = as ?? "span";
	const isEmpty = value.trim() === "";
	const editable = !disabled;
	const baseClasses = "rounded-md px-1.5 -mx-1.5 transition-colors";
	const interactiveClasses = cn(baseClasses, "cursor-text hover:bg-muted/50");

	const emptyClasses = isEmpty ? "text-muted-foreground italic" : undefined;

	if (editable) {
		const shown = isEmpty ? placeholder : value;
		return (
			<DisplayTag
				ref={attachDisplay}
				// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- DisplayTag renders the caller's block-level tag, which <button> cannot contain; role=button + tabIndex + keyboard handler provide equivalent a11y.
				role="button"
				tabIndex={0}
				onClick={startEdit}
				onKeyDown={handleDisplayKeyDown(startEdit)}
				// The name must hold the text that the button shows (WCAG 2.5.3).
				aria-label={shown === undefined ? ariaLabel : t`${ariaLabel}: ${shown}`}
				className={cn(
					interactiveClasses,
					emptyClasses,
					displayClassName,
					className,
				)}
			>
				{shown}
			</DisplayTag>
		);
	}

	return (
		<DisplayTag
			className={cn(baseClasses, emptyClasses, displayClassName, className)}
		>
			{isEmpty ? null : value}
		</DisplayTag>
	);
}

function useEditing(
	editing: boolean | undefined,
	onEditingChange: ((editing: boolean) => void) | undefined,
): [boolean, (editing: boolean) => void] {
	const [own, setOwn] = useState(false);
	return [editing ?? own, onEditingChange ?? setOwn];
}

function InlineEditor({
	multiline,
	draft,
	error,
	hint,
	ariaLabel,
	placeholder,
	isSaving,
	editorClassName,
	className,
	inputRef,
	onDraftChange,
	onKeyDown,
	onBlur,
}: {
	multiline: boolean;
	draft: string;
	error: string | undefined;
	hint: ReactNode;
	ariaLabel: string;
	placeholder?: string;
	isSaving: boolean;
	editorClassName?: string;
	className?: string;
	inputRef: (input: EditorElement | null) => void;
	onDraftChange: (next: string) => void;
	onKeyDown: (
		event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
	) => void;
	onBlur: () => void;
}) {
	const errorId = useId();
	return (
		<div className={cn("w-full", className)}>
			{multiline ? (
				<Textarea
					ref={inputRef}
					value={draft}
					onChange={(e) => onDraftChange(e.target.value)}
					onKeyDown={onKeyDown}
					onBlur={onBlur}
					aria-label={ariaLabel}
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? errorId : undefined}
					readOnly={isSaving}
					placeholder={placeholder}
					rows={6}
					className={cn("font-sans", editorClassName)}
				/>
			) : (
				<input
					ref={inputRef}
					value={draft}
					onChange={(e) => onDraftChange(e.target.value)}
					onKeyDown={onKeyDown}
					onBlur={onBlur}
					aria-label={ariaLabel}
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? errorId : undefined}
					readOnly={isSaving}
					placeholder={placeholder}
					className={cn(
						fieldTextClass,
						"-mx-1.5 w-full rounded-md border border-input bg-transparent px-1.5 outline-none",
						"focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring",
						"aria-invalid:border-destructive aria-invalid:ring-destructive/20",
						"read-only:opacity-disabled",
						editorClassName,
					)}
				/>
			)}
			{(Boolean(error) || hint) && (
				<div
					className={cn(
						textVariants({ size: "caption" }),
						"mt-1.5 flex items-center gap-2",
					)}
				>
					{error ? (
						<span id={errorId} className="text-destructive">
							{error}
						</span>
					) : (
						<span className="text-muted-foreground">{hint}</span>
					)}
				</div>
			)}
		</div>
	);
}

function handleDisplayKeyDown(startEdit: () => void) {
	return (e: KeyboardEvent<HTMLElement>) => {
		// The Enter that ended an edit can still be held.
		if (e.repeat) return;
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			startEdit();
		}
	};
}
