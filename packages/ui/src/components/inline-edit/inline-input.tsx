import {
	type ChangeEvent,
	type FocusEvent,
	type KeyboardEvent,
	type ReactNode,
	useEffectEvent,
	useId,
	useRef,
	useState,
} from "react";
import { useMountEffect } from "../../hooks/use-mount-effect";
import { cn } from "../../lib/utils";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { NumberInput } from "../number-input";
import { Text } from "../text";
import { useInlineCommit } from "./use-inline-commit";

type InlineInputVariant = "text" | "number" | "multiline";

export interface InlineInputSuggestion {
	value: string;
	label: string;
}

type Control = HTMLInputElement | HTMLTextAreaElement;

export interface InlineInputProps {
	value: string;
	/** Persist the new value. Reject to surface an inline error. */
	onSave: (next: string) => Promise<void>;
	/** The draft went back to the stored value without a save, or left the
	 *  screen with the field. */
	onDiscard?: () => void;
	ariaLabel: string;
	placeholder?: string;
	disabled?: boolean;
	/** Return a message to block the save and show it inline. */
	validate?: (next: string) => string | undefined;
	/** `number` opens a decimal keypad, and `multiline` a textarea that
	 *  saves on ⌘↩ / Ctrl+↩. */
	variant?: InlineInputVariant;
	/** A unit shown right of a `number`, e.g. `mm`. */
	suffix?: ReactNode;
	/** Values that the browser offers under a `text` or `number` field,
	 *  each with a short label. Any other value stays valid. */
	suggestions?: ReadonlyArray<InlineInputSuggestion>;
	className?: string;
	inputClassName?: string;
}

/**
 * Saves on blur or Enter. Escape reverts a changed draft and keeps the
 * focus; on a clean field, Escape reaches the dialog around it. Use it in
 * place of `<InlineEdit>` on a surface that is already in edit mode. An outside change to `value`
 * replaces the draft only while the field is idle, so neither a refetch nor
 * a rollback overwrites what the user typed. An edit made during a save is
 * saved next.
 */
export function InlineInput({
	value,
	onSave,
	onDiscard,
	ariaLabel,
	placeholder,
	disabled = false,
	validate,
	variant = "text",
	suffix,
	suggestions,
	className,
	inputClassName,
}: InlineInputProps) {
	const [committed, setCommitted] = useState(value);
	const [draft, setDraft] = useState(value);
	const { error, setError, saving, commit } = useInlineCommit(onSave, validate);
	const keepFocusRef = useRef(false);
	const queuedRef = useRef<string | null>(null);
	const errorId = useId();
	const suggestionsId = useId();

	// A condition can unmount the field in edit mode, and a save can end after
	// that. A refused draft that is no longer on screen must not hold the field.
	const mountedRef = useRef(true);
	const discard = useEffectEvent(() => onDiscard?.());
	useMountEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			// oxlint-disable-next-line react-hooks/rules-of-hooks -- `useMountEffect` runs this cleanup in an effect.
			discard();
		};
	});

	// The optimistic echo of the draft can outlive a refused save. Taken as
	// the stored value, it would let the rollback that follows clear the draft.
	if (!saving && value !== committed && value !== draft) {
		if (draft === committed) {
			setDraft(value);
		}
		setCommitted(value);
	}

	async function save(next: string, refocus: Control | null) {
		// During a save, `committed` is older than the value on its way.
		if (next === committed && !saving) {
			setError(undefined);
			onDiscard?.();
			return;
		}
		let pending: string | null = next;
		let focusTarget = refocus;
		while (pending !== null) {
			// oxlint-disable-next-line no-await-in-loop -- a queued draft saves only after the save before it ends.
			const result = await commit(pending);
			if (result === "busy") {
				queuedRef.current = pending;
				return;
			}
			if (result === "saved") setCommitted(pending);
			else if (mountedRef.current) focusTarget?.focus();
			else onDiscard?.();
			const queued = queuedRef.current;
			queuedRef.current = null;
			pending = queued === pending ? null : queued;
			focusTarget = null;
		}
	}

	function handleKeyDown(event: KeyboardEvent<Control>) {
		if (event.key === "Enter") {
			const saveKey = variant !== "multiline" || event.metaKey || event.ctrlKey;
			if (!saveKey) return;
			event.preventDefault();
			keepFocusRef.current = true;
			event.currentTarget.blur();
		} else if (event.key === "Escape") {
			if (draft === committed && error === undefined) return;
			event.stopPropagation();
			setDraft(committed);
			setError(undefined);
			onDiscard?.();
		}
	}

	const controlProps = {
		value: draft,
		onChange: (event: ChangeEvent<Control>) =>
			setDraft(event.currentTarget.value),
		onKeyDown: handleKeyDown,
		onBlur: (event: FocusEvent<Control>) => {
			const keepFocus = keepFocusRef.current;
			keepFocusRef.current = false;
			const control = event.currentTarget;
			void save(control.value, keepFocus ? control : null);
		},
		"aria-label": ariaLabel,
		"aria-invalid": error ? true : undefined,
		"aria-describedby": error ? errorId : undefined,
		disabled,
		placeholder,
	};
	const listProps = { list: suggestions ? suggestionsId : undefined };

	return (
		<div className={cn("w-full", className)}>
			{variant === "multiline" ? (
				<Textarea {...controlProps} rows={3} className={inputClassName} />
			) : variant === "number" ? (
				<NumberInput
					{...controlProps}
					{...listProps}
					suffix={suffix}
					className={cn("h-8", inputClassName)}
				/>
			) : (
				<Input
					{...controlProps}
					{...listProps}
					type={variant}
					className={cn("h-8", inputClassName)}
				/>
			)}
			{suggestions && variant !== "multiline" ? (
				<datalist id={suggestionsId}>
					{suggestions.map(({ value: option, label }) => (
						<option key={option} value={option}>
							{label}
						</option>
					))}
				</datalist>
			) : null}
			{error ? (
				<Text
					as="p"
					id={errorId}
					size="caption"
					className="mt-1.5 text-destructive"
				>
					{error}
				</Text>
			) : null}
		</div>
	);
}
