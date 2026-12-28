/**
 * Tests for `<FormDialog>` — the form-shaped Dialog scaffold.
 *
 * The primitive owns three load-bearing behaviors that the dialog
 * forms in the web app rely on:
 *
 *   - Clean close (form not dirty) propagates through unchanged.
 *   - Close while dirty + `confirmDiscardOnDirty: true` (default)
 *     prompts the user; cancel keeps the dialog open, confirm closes.
 *   - Close while pending is silently blocked — Cancel button is
 *     disabled, Esc / overlay click also no-op so the user can't
 *     orphan an in-flight submission.
 *
 * Confirm dialog is an AlertDialog rendered via `<ConfirmProvider>`;
 * we find its action button and click it to confirm.
 */

import { ConfirmProvider } from "@geonosis/ui/components/confirm-dialog";
import { FormDialog, type FormSurface } from "@geonosis/ui/forms";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { type UseFormReturn, useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
	CredenzaChangeEventDetails,
	CredenzaProps,
} from "../src/components/credenza/credenza";
import {
	type RenderNavigationBlocker,
	type NavigationBlockerOptions,
	NavigationBlockerProvider,
} from "../src/forms/navigation-blocker";
import { holdExitAnimations, scrimSlots } from "./fixtures/overlays";

const blocker = vi.hoisted(() => ({
	options: null as NavigationBlockerOptions | null,
}));

// Base UI animates a dismissal only when the handler cancels it before
// it returns. The tests call the handler that FormDialog gives Credenza.
const credenza = vi.hoisted(() => ({
	onOpenChange: null as CredenzaProps["onOpenChange"] | null,
}));

vi.mock("../src/components/credenza/credenza", async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import("../src/components/credenza/credenza")
		>();
	return {
		...actual,
		Credenza: (props: CredenzaProps) => {
			credenza.onOpenChange = props.onOpenChange;
			return <actual.Credenza {...props} />;
		},
	};
});

function dismiss(cancel: () => void) {
	const details: CredenzaChangeEventDetails = {
		reason: "escape-key",
		event: new KeyboardEvent("keydown", { key: "Escape" }),
		cancel,
		allowPropagation: () => {},
		isCanceled: false,
		isPropagationAllowed: false,
		trigger: undefined,
		preventUnmountOnClose: () => {},
	};
	if (!credenza.onOpenChange) throw new Error("Credenza is not rendered");
	const onOpenChange = credenza.onOpenChange;
	act(() => onOpenChange(false, details));
}

function capture(options: NavigationBlockerOptions) {
	blocker.options = options;
}

const testNavigationBlocker: RenderNavigationBlocker = (options) => {
	capture(options);
	return null;
};

/** Starts a navigation. It resolves `true` when the guard stops it. */
function navigate(): Promise<boolean> {
	const options = blocker.options;
	if (!options) throw new Error("the form registered no navigation guard");
	let blocked: Promise<boolean> | undefined;
	act(() => {
		blocked = options.shouldBlockFn();
	});
	if (!blocked) throw new Error("the guard returned no decision");
	return blocked;
}

interface FormValues {
	name: string;
}

function Host({ children }: { children: ReactNode }) {
	return (
		<ConfirmProvider>
			<NavigationBlockerProvider
				renderNavigationBlocker={testNavigationBlocker}
			>
				{children}
			</NavigationBlockerProvider>
		</ConfirmProvider>
	);
}

interface ProbeProps {
	surface?: FormSurface;
	pending?: boolean;
	confirmDiscardOnDirty?: boolean;
	navigationGuard?: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmit?: (values: FormValues) => void;
	/** Imperative handle so the test can dirty / reset the form
	 *  outside the render. */
	expose?: (form: UseFormReturn<FormValues>) => void;
}

function Probe({
	surface,
	pending,
	confirmDiscardOnDirty,
	navigationGuard,
	onOpenChange,
	onSubmit,
	expose,
}: ProbeProps) {
	const form = useForm<FormValues>({
		defaultValues: { name: "" },
		mode: "onSubmit",
	});
	expose?.(form);
	return (
		<FormDialog<FormValues>
			open={true}
			onOpenChange={onOpenChange}
			title="Edit run"
			form={form}
			onSubmit={onSubmit ?? (() => undefined)}
			submitLabel="Save"
			{...(surface !== undefined && { surface })}
			{...(pending !== undefined && { pending })}
			{...(confirmDiscardOnDirty !== undefined && {
				confirmDiscardOnDirty,
			})}
			{...(navigationGuard !== undefined && { navigationGuard })}
		>
			<input aria-label="name" type="text" {...form.register("name")} />
		</FormDialog>
	);
}

function ClosingProbe() {
	const [open, setOpen] = useState(true);
	const form = useForm<FormValues>({ defaultValues: { name: "" } });
	return (
		<FormDialog<FormValues>
			open={open}
			onOpenChange={setOpen}
			title="Edit run"
			form={form}
			onSubmit={() => undefined}
			submitLabel="Save"
		>
			<input aria-label="name" type="text" {...form.register("name")} />
		</FormDialog>
	);
}

describe("FormDialog", () => {
	beforeEach(() => {
		blocker.options = null;
	});

	it("clean close propagates to onOpenChange without prompting", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} />
			</Host>,
		);

		await user.click(screen.getByRole("button", { name: /cancel/i }));

		// No discard prompt — form is clean, so Cancel propagates
		// directly to the caller's onOpenChange.
		expect(
			screen.queryByRole("alertdialog", { name: /discard/i }),
		).not.toBeInTheDocument();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("lets a clean dismissal through, so Base UI animates it", () => {
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} />
			</Host>,
		);
		const cancel = vi.fn();

		dismiss(cancel);

		expect(cancel).not.toHaveBeenCalled();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("cancels a dirty dismissal at once, then closes when Discard is confirmed", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} />
			</Host>,
		);
		await user.type(screen.getByLabelText("name"), "geonosis");
		const cancel = vi.fn();

		dismiss(cancel);

		expect(cancel).toHaveBeenCalledOnce();
		expect(onOpenChange).not.toHaveBeenCalled();
		await user.click(await screen.findByRole("button", { name: /^discard$/i }));
		await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
	});

	it("dirty close opens the discard prompt; cancelling the prompt keeps the dialog open", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} />
			</Host>,
		);

		// Type into the form → makes it dirty.
		await user.type(screen.getByLabelText("name"), "geonosis");
		expect(screen.getByLabelText("name")).toHaveValue("geonosis");

		await user.click(screen.getByRole("button", { name: /cancel/i }));

		// Wait for the discard prompt's destructive button to appear —
		// proves the prompt opened.
		await screen.findByRole("button", { name: /^discard$/i });

		await user.click(screen.getByRole("button", { name: "Keep editing" }));

		// onOpenChange must NOT have been invoked with false — the
		// user cancelled the discard.
		expect(onOpenChange).not.toHaveBeenCalledWith(false);
	});

	it("dirty close → confirm Discard → onOpenChange(false) propagates", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} />
			</Host>,
		);

		await user.type(screen.getByLabelText("name"), "geonosis");

		await user.click(screen.getByRole("button", { name: /cancel/i }));

		// Wait for the destructive "Discard" action button (exact match).
		const discardButton = await screen.findByRole("button", {
			name: /^discard$/i,
		});
		await user.click(discardButton);

		await waitFor(() => {
			expect(onOpenChange).toHaveBeenCalledWith(false);
		});
	});

	it("keeps one scrim while the prompt and the form close after Discard", async () => {
		holdExitAnimations();
		const user = userEvent.setup();
		render(
			<Host>
				<ClosingProbe />
			</Host>,
		);
		const formScrims = scrimSlots();
		await user.type(screen.getByLabelText("name"), "geonosis");
		await user.click(screen.getByRole("button", { name: /cancel/i }));

		await user.click(await screen.findByRole("button", { name: /^discard$/i }));

		await waitFor(() =>
			expect(
				screen.getByRole("dialog", { name: "Edit run", hidden: true }),
			).toHaveAttribute("data-closed"),
		);
		expect(
			document.querySelector('[data-slot="alert-dialog-overlay"][data-closed]'),
		).toHaveAttribute("data-stacked");
		expect(scrimSlots()).toEqual(formScrims);
	});

	it("clean navigation proceeds without prompting", async () => {
		render(
			<Host>
				<Probe onOpenChange={vi.fn()} />
			</Host>,
		);

		await expect(navigate()).resolves.toBe(false);
		expect(
			screen.queryByRole("button", { name: /^discard$/i }),
		).not.toBeInTheDocument();
	});

	it("dirty navigation opens the discard prompt and proceeds when confirmed", async () => {
		const user = userEvent.setup();
		render(
			<Host>
				<Probe onOpenChange={vi.fn()} />
			</Host>,
		);

		await user.type(screen.getByLabelText("name"), "geonosis");
		const blocked = navigate();

		await user.click(await screen.findByRole("button", { name: /^discard$/i }));

		await expect(blocked).resolves.toBe(false);
	});

	it("dirty navigation stays blocked when discard is cancelled", async () => {
		const user = userEvent.setup();
		render(
			<Host>
				<Probe onOpenChange={vi.fn()} />
			</Host>,
		);

		await user.type(screen.getByLabelText("name"), "geonosis");
		const blocked = navigate();

		await screen.findByRole("button", { name: /^discard$/i });
		await user.click(screen.getByRole("button", { name: "Keep editing" }));

		await expect(blocked).resolves.toBe(true);
	});

	it("`confirmDiscardOnDirty: false` skips the prompt even when dirty", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} confirmDiscardOnDirty={false} />
			</Host>,
		);

		await user.type(screen.getByLabelText("name"), "geonosis");
		await user.click(screen.getByRole("button", { name: /cancel/i }));

		expect(
			screen.queryByRole("alertdialog", { name: /discard/i }),
		).not.toBeInTheDocument();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("`confirmDiscardOnDirty: false` also turns off the navigation guard by default", () => {
		render(
			<Host>
				<Probe onOpenChange={vi.fn()} confirmDiscardOnDirty={false} />
			</Host>,
		);

		expect(blocker.options).toBeNull();
	});

	it("`navigationGuard` keeps the guard of a form that closes without a prompt", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe
					onOpenChange={onOpenChange}
					confirmDiscardOnDirty={false}
					navigationGuard
				/>
			</Host>,
		);

		await user.type(screen.getByLabelText("name"), "geonosis");
		const blocked = navigate();
		await screen.findByRole("button", { name: /^discard$/i });
		await user.click(screen.getByRole("button", { name: "Keep editing" }));

		await expect(blocked).resolves.toBe(true);
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("close during pending submission is blocked — Cancel is disabled and onOpenChange(false) is ignored", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} pending={true} />
			</Host>,
		);

		// Cancel button is disabled while pending — clicks are a no-op
		// at the DOM level.
		const cancel = screen.getByRole("button", { name: /cancel/i });
		expect(cancel).toBeDisabled();
		// Submit also disabled, but it keeps the focus.
		expect(screen.getByRole("button", { name: /save/i })).toHaveAttribute(
			"aria-disabled",
			"true",
		);
		// Even bypassing the disable via fireEvent: the dialog's own
		// onOpenChange handler short-circuits on `pending`.
		await user.click(cancel).catch(() => undefined);
		expect(onOpenChange).not.toHaveBeenCalledWith(false);
	});

	it("announces the refusal of the server", () => {
		let form: UseFormReturn<FormValues> | undefined;
		render(
			<Host>
				<Probe
					onOpenChange={vi.fn()}
					expose={(exposed) => {
						form = exposed;
					}}
				/>
			</Host>,
		);

		act(() => form?.setError("root.serverError", { message: "Name taken" }));

		expect(screen.getByRole("alert")).toHaveTextContent("Name taken");
	});

	it("submit fires onSubmit with the form values", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		const onSubmit = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} onSubmit={onSubmit} />
			</Host>,
		);

		await user.type(screen.getByLabelText("name"), "geonosis");
		await user.click(screen.getByRole("button", { name: /save/i }));

		await waitFor(() => {
			expect(onSubmit).toHaveBeenCalledTimes(1);
		});
		expect(onSubmit).toHaveBeenLastCalledWith(
			{ name: "geonosis" },
			expect.anything(),
		);
	});

	it("a form opened from a field submits only itself", async () => {
		const user = userEvent.setup();
		const outerSubmit = vi.fn();
		const innerSubmit = vi.fn();
		render(
			<Host>
				<NestedProbe onOuterSubmit={outerSubmit} onInnerSubmit={innerSubmit} />
			</Host>,
		);

		await user.click(screen.getByRole("button", { name: /add contact/i }));

		await waitFor(() => expect(innerSubmit).toHaveBeenCalledOnce());
		expect(outerSubmit).not.toHaveBeenCalled();
	});
});

function NestedProbe({
	onOuterSubmit,
	onInnerSubmit,
}: {
	onOuterSubmit: () => void;
	onInnerSubmit: () => void;
}) {
	const outer = useForm<FormValues>({ defaultValues: { name: "" } });
	const inner = useForm<FormValues>({ defaultValues: { name: "" } });
	return (
		<FormDialog<FormValues>
			open={true}
			onOpenChange={() => undefined}
			title="Edit issue"
			form={outer}
			onSubmit={onOuterSubmit}
			submitLabel="Save"
		>
			<FormDialog<FormValues>
				open={true}
				onOpenChange={() => undefined}
				title="New contact"
				form={inner}
				onSubmit={onInnerSubmit}
				submitLabel="Add contact"
			>
				<input aria-label="contact name" {...inner.register("name")} />
			</FormDialog>
		</FormDialog>
	);
}

describe("FormDialog on a phone", () => {
	setupViewport({ initial: "mobile" });

	it("fills the screen with Cancel, the title, and Save in the top bar", async () => {
		const user = userEvent.setup();
		const onSubmit = vi.fn();
		render(
			<Host>
				<Probe surface="sheet" onOpenChange={vi.fn()} onSubmit={onSubmit} />
			</Host>,
		);

		const sheet = screen.getByRole("dialog", { name: "Edit run" });
		const topBar = sheet.querySelector<HTMLElement>(
			'[data-slot="drawer-header"]',
		);
		if (!topBar) throw new Error("the sheet has no top bar");
		expect(
			within(topBar).getByRole("button", { name: "Cancel" }),
		).toBeInTheDocument();
		expect(
			within(topBar).getByRole("heading", { name: "Edit run" }),
		).toBeInTheDocument();

		await user.type(screen.getByLabelText("name"), "geonosis");
		await user.click(within(topBar).getByRole("button", { name: /save/i }));

		await waitFor(() => {
			expect(onSubmit).toHaveBeenCalledTimes(1);
		});
	});

	it("asks to discard a dirty full-screen sheet before the drawer closes", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe surface="sheet" onOpenChange={onOpenChange} />
			</Host>,
		);
		await user.type(screen.getByLabelText("name"), "geonosis");

		await user.keyboard("{Escape}");

		await screen.findByRole("button", { name: /^discard$/i });
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("asks to discard a dirty form on a tap outside the bottom sheet", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} />
			</Host>,
		);

		await user.type(screen.getByLabelText("name"), "geonosis");
		const overlay = document.querySelector<HTMLElement>(
			'[data-slot="drawer-overlay"]',
		);
		if (!overlay) throw new Error("the bottom sheet has no overlay");
		await user.click(overlay);

		await screen.findByRole("button", { name: /^discard$/i });
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("asks to discard a dirty form on the bottom sheet's Close button", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Host>
				<Probe onOpenChange={onOpenChange} />
			</Host>,
		);
		await user.type(screen.getByLabelText("name"), "geonosis");

		const sheet = screen.getByRole("dialog", { name: "Edit run" });
		await user.click(within(sheet).getByRole("button", { name: "Close" }));

		await screen.findByRole("button", { name: /^discard$/i });
		expect(onOpenChange).not.toHaveBeenCalled();
	});
});
