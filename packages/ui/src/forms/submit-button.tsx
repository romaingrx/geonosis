import {
	matchesKeyboardEvent,
	type RegisterableHotkeyChord,
} from "@tanstack/hotkeys";
import { type ComponentProps, type ReactNode, useCallback } from "react";
import { IconButton } from "../components/icon-button";
import { formatShortcutChips } from "../lib/shortcut-format";
import { Button } from "../ui/button";
import { KbdSequence } from "../ui/kbd";

const SUBMIT_HOTKEY = "Mod+Enter";

export interface SubmitButtonProps extends Omit<
	ComponentProps<typeof Button>,
	"type"
> {
	/**
	 * `true` while the form's mutation is in flight. Disables the button
	 * and renders a leading spinner.
	 */
	pending?: boolean;
	/**
	 * The keys that submit the closest `<form>` with this button. Its chip
	 * renders on the button. Defaults to Cmd+Enter on a Mac and Ctrl+Enter elsewhere. Set `false` for forms
	 * where the hotkey would conflict (e.g. an embedded code editor).
	 */
	hotkey?: RegisterableHotkeyChord | false;
	children: ReactNode;
}

/**
 * `<button type="submit">` with a leading spinner, a trailing `⌘↵`
 * chip, and a form-level listener for its keys that submits the
 * closest form regardless of which child has focus. Chip and listener
 * live on the same component so they can't drift — you can't ship the
 * affordance without the behaviour, or vice versa.
 *
 * ```tsx
 * const { mutation, onSubmit } = useLoginForm();
 * <SubmitButton pending={mutation.isPending}>Sign in</SubmitButton>
 * ```
 */
export function SubmitButton({
	pending = false,
	hotkey = SUBMIT_HOTKEY,
	children,
	...props
}: SubmitButtonProps) {
	const submitOnHotkey = useSubmitOnHotkey(hotkey);
	return (
		<Button
			ref={submitOnHotkey}
			type="submit"
			data-slot="submit-button"
			loading={pending}
			focusableWhenDisabled
			{...props}
		>
			{children}
			{hotkey === false ? null : (
				<KbdSequence chips={formatShortcutChips(hotkey)} />
			)}
		</Button>
	);
}

/** A {@link SubmitButton} with only an icon. Its tooltip shows the keys. */
export function SubmitIconButton({
	label,
	pending = false,
	...props
}: ComponentProps<typeof IconButton> & { pending?: boolean }) {
	return (
		<IconButton
			ref={useSubmitOnHotkey(SUBMIT_HOTKEY)}
			type="submit"
			data-slot="submit-button"
			label={label}
			tooltip={`${label} ${formatShortcutChips(SUBMIT_HOTKEY).join(" ")}`}
			loading={pending}
			focusableWhenDisabled
			variant="default"
			{...props}
		/>
	);
}

const useSubmitOnHotkey = (hotkey: RegisterableHotkeyChord | false) =>
	useCallback(
		(button: HTMLButtonElement | null) =>
			hotkey === false ? undefined : listen(button, hotkey),
		[hotkey],
	);

function listen(
	button: HTMLButtonElement | null,
	hotkey: RegisterableHotkeyChord,
): (() => void) | undefined {
	const form = button?.form;
	if (!button || !form) return undefined;
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.defaultPrevented || !matchesKeyboardEvent(e, hotkey)) return;
		if (button.disabled || button.getAttribute("aria-disabled") === "true")
			return;
		e.preventDefault();
		form.requestSubmit(button);
	};
	// A rich text box keeps each Enter for itself, so the form takes it first.
	form.addEventListener("keydown", onKeyDown, { capture: true });
	return () =>
		form.removeEventListener("keydown", onKeyDown, { capture: true });
}
