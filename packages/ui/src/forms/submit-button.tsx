import type { ComponentProps, ReactNode } from "react";
import { formatShortcutChips } from "../lib/shortcut-format";
import { Button } from "../ui/button";
import { KbdSequence } from "../ui/kbd";

const SUBMIT_HOTKEY_CHIPS = formatShortcutChips("Mod+Enter");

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
	 * Whether Cmd/Ctrl+Enter submits the closest `<form>` and the chip
	 * renders on the button. Defaults to `true`. Set `false` for forms
	 * where the hotkey would conflict (e.g. an embedded code editor).
	 */
	hotkey?: boolean;
	children: ReactNode;
}

/**
 * `<button type="submit">` with a leading spinner, a trailing `⌘↵`
 * chip, and a form-level Cmd/Ctrl+Enter listener that submits the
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
	hotkey = true,
	children,
	...props
}: SubmitButtonProps) {
	return (
		<Button
			ref={hotkey ? submitOnModEnter : undefined}
			type="submit"
			data-slot="submit-button"
			loading={pending}
			focusableWhenDisabled
			{...props}
		>
			{children}
			{hotkey && <KbdSequence chips={SUBMIT_HOTKEY_CHIPS} />}
		</Button>
	);
}

function submitOnModEnter(
	button: HTMLButtonElement | null,
): (() => void) | undefined {
	const form = button?.form;
	if (!button || !form) return undefined;
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.defaultPrevented || e.isComposing) return;
		if (e.key !== "Enter") return;
		if (!(e.metaKey || e.ctrlKey)) return;
		if (button.disabled || button.getAttribute("aria-disabled") === "true")
			return;
		e.preventDefault();
		form.requestSubmit(button);
	};
	form.addEventListener("keydown", onKeyDown);
	return () => form.removeEventListener("keydown", onKeyDown);
}
