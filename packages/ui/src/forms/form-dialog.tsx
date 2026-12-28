import { t } from "@lingui/core/macro";
import { type ComponentType, type ReactNode, useId } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { AppSheet } from "../components/app-sheet/app-sheet";
import { FullScreenSheet } from "../components/app-sheet/full-screen-sheet";
import {
	Credenza,
	CredenzaBody,
	type CredenzaChangeEventDetails,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "../components/credenza/credenza";
import { Text } from "../components/text";
import { useIsMobile } from "../hooks/use-mobile";
import { CloseIcon } from "../icons";
import { cn } from "../lib/utils";
import { Button } from "../ui/button";
import { Form } from "./form";
import { useConfirmDiscard } from "./form-navigation-guard";
import { SubmitButton } from "./submit-button";

const SIZE_CLASS = {
	default: "sm:max-w-lg",
	lg: "sm:max-w-2xl",
	xl: "sm:max-w-4xl",
} as const;

export type FormDialogSize = keyof typeof SIZE_CLASS;

export type FormSurface = "dialog" | "sheet" | "composer";

type Viewport = "desktop" | "phone";

/**
 * The frame a surface puts around the form. Body and buttons are built once
 * in `FormDialog`; a shell only decides how they're arranged — so adding a
 * surface is a `FormSurface` member plus a `SURFACES` entry. Note the
 * buttons are siblings of the `<form>`, not descendants (see `formId` below).
 */
interface SurfaceShellProps {
	open: boolean;
	onOpenChange: (
		open: boolean,
		eventDetails: CredenzaChangeEventDetails,
	) => void;
	title: ReactNode;
	description?: ReactNode;
	size: FormDialogSize;
	className?: string;
	cancel: CancelAction;
	submit: ReactNode;
	/** Shows before the buttons, such as a "Create more" switch. */
	footerStart?: ReactNode;
	children: ReactNode;
}

/** Each shell draws Cancel in its own style. */
interface CancelAction {
	label: ReactNode;
	onClick: () => void;
	disabled: boolean;
}

function CancelButton({ label, onClick, disabled }: CancelAction) {
	return (
		<Button
			type="button"
			variant="outline"
			onClick={onClick}
			disabled={disabled}
		>
			{label}
		</Button>
	);
}

/** The parts of a dialog that the composer draws in its own way. */
interface DialogLook {
	content?: string;
	header?: string;
	footer?: string;
	cancel: boolean;
}

const PLAIN_DIALOG: DialogLook = { cancel: true };

/** `Credenza` turns into a bottom sheet on a phone by itself. */
function DialogShell({
	open,
	onOpenChange,
	title,
	description,
	size,
	className,
	cancel,
	submit,
	footerStart,
	look = PLAIN_DIALOG,
	children,
}: SurfaceShellProps & { look?: DialogLook }) {
	return (
		<Credenza open={open} onOpenChange={onOpenChange}>
			<CredenzaContent
				className={cn(SIZE_CLASS[size], look.content, className)}
			>
				<CredenzaHeader className={look.header}>
					<CredenzaTitle>{title}</CredenzaTitle>
					{description === undefined ? null : (
						<CredenzaDescription>{description}</CredenzaDescription>
					)}
				</CredenzaHeader>
				<CredenzaBody>{children}</CredenzaBody>
				<CredenzaFooter className={look.footer}>
					{footerStart}
					{look.cancel ? <CancelButton {...cancel} /> : null}
					{submit}
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}

/** Delegates to `AppSheet`, the app's single sheet chrome, so form panels
 *  and task sheets can't drift apart. */
function SheetShell({
	open,
	onOpenChange,
	title,
	description,
	size,
	className,
	cancel,
	submit,
	footerStart,
	children,
}: SurfaceShellProps) {
	return (
		<AppSheet
			open={open}
			onOpenChange={onOpenChange}
			heading={{ title, description, showDescription: true }}
			className={cn(SIZE_CLASS[size], className)}
			// The wide preset is not wider than `xl`.
			widenable={size !== "xl"}
			footer={
				<>
					{footerStart}
					<CancelButton {...cancel} />
					{submit}
				</>
			}
		>
			<div className="p-4">{children}</div>
		</AppSheet>
	);
}

function FullScreenSheetShell({
	open,
	onOpenChange,
	title,
	description,
	cancel,
	submit,
	footerStart,
	children,
}: SurfaceShellProps) {
	return (
		<FullScreenSheet
			open={open}
			onOpenChange={onOpenChange}
			title={title}
			description={description}
			leading={
				<Button
					type="button"
					variant="ghost"
					size="icon"
					onClick={cancel.onClick}
					disabled={cancel.disabled}
				>
					<CloseIcon />
					<span className="sr-only">{cancel.label}</span>
				</Button>
			}
			trailing={submit}
		>
			{children}
			{footerStart}
		</FullScreenSheet>
	);
}

const COMPOSER_DIALOG: DialogLook = {
	content: "md:gap-4 md:p-4",
	header: "sr-only",
	footer: "md:items-center",
	cancel: false,
};

/**
 * A short form that reads as a note, as the issue composer of Linear: the
 * fields draw their own crumbs, title, and property chips. The title of
 * the dialog names it for a screen reader only, and the close button of
 * the dialog replaces Cancel.
 */
function ComposerShell(props: SurfaceShellProps) {
	return <DialogShell {...props} look={COMPOSER_DIALOG} />;
}

function useViewport(): Viewport {
	return useIsMobile() ? "phone" : "desktop";
}

const SURFACES: Record<
	FormSurface,
	Record<Viewport, ComponentType<SurfaceShellProps>>
> = {
	dialog: { desktop: DialogShell, phone: DialogShell },
	sheet: { desktop: SheetShell, phone: FullScreenSheetShell },
	composer: { desktop: ComposerShell, phone: ComposerShell },
};

/** `TValues` is what the fields hold. `TOutput` is what the resolver of
 *  the form gives on a valid submit. */
export interface FormDialogProps<
	TValues extends FieldValues,
	TOutput extends FieldValues = TValues,
> {
	open: boolean;
	/**
	 * Receives `next` open state. When called with `false`, the primitive
	 * automatically prompts to discard a dirty form (if
	 * `confirmDiscardOnDirty` — default `true`) before letting the close
	 * propagate. The handler should reset form + side state when called
	 * with `false`.
	 */
	onOpenChange: (open: boolean) => void;
	title: ReactNode;
	description?: ReactNode;
	form: UseFormReturn<TValues, unknown, TOutput>;
	/**
	 * Called with the validated form values. Already wrapped in
	 * `form.handleSubmit` by the primitive — pass the inner handler.
	 */
	onSubmit: (values: TOutput) => void | Promise<void>;
	submitLabel: ReactNode;
	cancelLabel?: ReactNode;
	/**
	 * Disable submit independent of `form.formState.isValid`. Use when
	 * a non-form state slot (file picker, source picker, …) gates the
	 * submission.
	 */
	submitDisabled?: boolean;
	/** Pass `mutation.isPending` — disables both Cancel and Submit and
	 *  shows a leading spinner on Submit. */
	pending?: boolean;
	/** Whether the Submit button binds Cmd/Ctrl+Enter and shows the
	 *  shortcut chip. Default `true` — kept on the same primitive so
	 *  the affordance and behaviour can't drift apart. Disable when the
	 *  body hosts an embedded editor that needs the hotkey. */
	submitHotkey?: boolean;
	size?: FormDialogSize;
	/** Modal dialog (default) or a side sheet. Longer forms read better
	 *  in a sheet — the body scrolls and the footer stays pinned. A
	 *  `composer` fits a new small record with a title and a few chips. */
	surface?: FormSurface;
	/** Shows before the buttons, such as a "Create more" switch. */
	footerStart?: ReactNode;
	/** Prompt "Discard changes?" when the user dismisses a dirty form.
	 *  Default `true`. Set `false` to allow silent dismissal (rare —
	 *  forms with auto-save state, etc.). */
	confirmDiscardOnDirty?: boolean;
	/** Ask before a navigation or a page unload discards a dirty form.
	 *  Defaults to `confirmDiscardOnDirty`. Keep it on for a form that
	 *  saves itself on close: a navigation does not close the form. */
	navigationGuard?: boolean;
	/** Whether the form has unsaved state outside React Hook Form. */
	isDirty?: boolean;
	className?: string;
	children: ReactNode;
}

function useCloseRequest({
	pending,
	confirmDiscardOnDirty,
	isDirty,
	onOpenChange,
}: {
	pending: boolean;
	confirmDiscardOnDirty: boolean;
	isDirty: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const confirmDiscard = useConfirmDiscard();
	const mustConfirmDiscard = confirmDiscardOnDirty && isDirty;

	function requestClose() {
		// Closing mid-submit would orphan the request.
		if (pending) return;
		if (!mustConfirmDiscard) {
			onOpenChange(false);
			return;
		}
		void confirmDiscard({}).then((ok) => {
			if (ok) onOpenChange(false);
		});
	}

	function handleOpenChange(
		next: boolean,
		eventDetails: CredenzaChangeEventDetails,
	) {
		if (next) {
			onOpenChange(true);
			return;
		}
		// Base UI must hear the refusal before the handler returns. A drawer
		// that waits reverts its swipe, then closes later with no animation.
		if (pending || mustConfirmDiscard) eventDetails.cancel();
		requestClose();
	}

	return { requestClose, handleOpenChange };
}

/** A form without its own choice guards navigation as it guards a close. */
function guardsNavigation(
	navigationGuard: boolean | undefined,
	confirmDiscardOnDirty: boolean,
): boolean {
	return navigationGuard ?? confirmDiscardOnDirty;
}

/**
 * Form-shaped modal scaffold. Owns the chrome every feature form otherwise
 * re-implements: the surface wrapper, Form context, the `<form>` element,
 * the Cancel + Submit buttons (disabled while pending, spinner on Submit),
 * the `root.serverError` message, and the discard-on-dirty prompt. Fields
 * come in as children.
 *
 * `surface` picks the frame via `SURFACES` — `dialog` (default), `sheet`
 * (via `AppSheet`), or `composer` — so a form moves between them by
 * flipping one prop.
 * Below 768 px the dialog is a bottom sheet and the sheet fills the screen, so feature code never reads the width.
 *
 * Requires a `<ConfirmProvider>` ancestor (mounted in the app shell).
 */
export function FormDialog<
	TValues extends FieldValues,
	TOutput extends FieldValues = TValues,
>({
	open,
	onOpenChange,
	title,
	description,
	form,
	onSubmit,
	submitLabel,
	cancelLabel = t`Cancel`,
	submitDisabled = false,
	pending = false,
	submitHotkey = true,
	size = "default",
	surface = "dialog",
	confirmDiscardOnDirty = true,
	navigationGuard,
	isDirty: isDirtyOverride,
	className,
	footerStart,
	children,
}: FormDialogProps<TValues, TOutput>) {
	// The sheets pin the buttons outside the scrolling body, so the submit
	// button isn't a descendant of the `<form>`. `<form id>` + `<button form>`
	// associates them anyway — `button.form` resolves through the attribute,
	// so SubmitButton's Cmd+Enter listener still binds.
	const formId = `${useId()}-form`;

	const formIsDirty = form.formState.isDirty;
	const isDirty = open && (formIsDirty || isDirtyOverride === true);

	// `formState` is a Proxy that only subscribes to what's read during
	// render. These two reads register that dependency — drop them and
	// `handleOpenChange` silently sees a stale `isDirty: false`, so the
	// discard prompt stops firing.
	const rootError = form.formState.errors.root?.serverError;

	const { requestClose, handleOpenChange } = useCloseRequest({
		pending,
		confirmDiscardOnDirty,
		isDirty,
		onOpenChange,
	});

	const Shell = SURFACES[surface][useViewport()];

	return (
		<Shell
			open={open}
			onOpenChange={handleOpenChange}
			title={title}
			description={description}
			size={size}
			className={className}
			cancel={{
				label: cancelLabel,
				onClick: requestClose,
				disabled: pending,
			}}
			footerStart={footerStart}
			submit={
				<SubmitButton
					form={formId}
					pending={pending}
					disabled={submitDisabled || pending}
					hotkey={submitHotkey}
				>
					{submitLabel}
				</SubmitButton>
			}
		>
			<Form
				{...form}
				isDirty={isDirtyOverride}
				navigationGuard={
					open && guardsNavigation(navigationGuard, confirmDiscardOnDirty)
				}
			>
				<form
					id={formId}
					onSubmit={(event) => {
						// React bubbles a submit through portals, so a form opened from a
						// field of this one would submit this one too.
						event.stopPropagation();
						return form.handleSubmit(onSubmit)(event);
					}}
					className="flex flex-col gap-5"
					noValidate
				>
					{children}
					{rootError?.message ? (
						<Text as="p" data-slot="form-message" className="text-destructive">
							{rootError.message}
						</Text>
					) : null}
				</form>
			</Form>
		</Shell>
	);
}

/** `<FormDialog surface="sheet">` under a name that reads at the call site.
 *  Prefer it for longer create/edit forms. */
export function FormSheet<
	TValues extends FieldValues,
	TOutput extends FieldValues = TValues,
>(props: Omit<FormDialogProps<TValues, TOutput>, "surface">) {
	return <FormDialog<TValues, TOutput> {...props} surface="sheet" />;
}
