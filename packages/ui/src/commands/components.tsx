import { useRender } from "@base-ui/react/use-render";
import { t } from "@lingui/core/macro";
import type {
	ComponentProps,
	PropsWithChildren,
	ReactElement,
	ReactNode,
} from "react";
import {
	ActionMenuItem,
	type ActionMenuItemProps,
	ActionMenuRadioGroup,
	ActionMenuSub,
	LeadingIcon,
} from "../components/action-menu";
import { ComboboxListItem } from "../components/combobox";
import { PropertyChip, type PropertyChipProps } from "../components/property";
import { ChevronRightIcon } from "../icons";
import type { ShortcutChips } from "../lib/shortcut-format";
import { cn } from "../lib/utils";
import type { ButtonVariants } from "../ui/button";
import { Button } from "../ui/button";
import { KbdSequence } from "../ui/kbd";
import {
	Tooltip,
	TooltipContent,
	type TooltipDelay,
	TooltipTrigger,
} from "../ui/tooltip";
import { CommandsHotkeysRoot } from "./bridge";
import { commandToAriaKeyShortcuts } from "./chips";
import {
	useCommandShortcut,
	useIsPassive,
	useOptionalCommand,
	useRunCommand,
} from "./hooks";
import type {
	Command,
	CommandId,
	CommandSpec,
	PickerLoadError,
	PickerPage,
} from "./types";

/**
 * Wrap the app once near the root. Provides TSH's hotkeys context;
 * the command store itself is a module-scope singleton and needs no
 * provider.
 */
export function CommandsProvider({ children }: PropsWithChildren) {
	return <CommandsHotkeysRoot>{children}</CommandsHotkeysRoot>;
}

export interface CommandMenuItemProps extends Omit<
	ActionMenuItemProps,
	"onClick" | "children" | "variant"
> {
	commandId: CommandId;
	/**
	 * When `true` (default), a disabled command still renders as a
	 * greyed-out menu row — surfaces "this action exists but you can't
	 * use it here", which is useful for discoverability in menus. Set
	 * to `false` to drop the row entirely when the command is disabled.
	 */
	showIfDisabled?: boolean;
}

/**
 * An ActionMenu item driven by a registered command. Takes only the
 * `commandId` — label, icon, shortcut, destructive styling, and the
 * click handler all come from the registry. Typos in `commandId`
 * fail at compile time because of the `CommandId` brand.
 */
export function CommandMenuItem({
	commandId,
	className,
	showIfDisabled = true,
	...rest
}: CommandMenuItemProps) {
	const command = useOptionalCommand(commandId);
	const shortcut = useCommandShortcut(commandId);
	const runCommand = useRunCommand();
	if (!command) return null;
	if (command.enabled === false && !showIfDisabled) return null;
	const Icon = command.icon;

	return (
		<ActionMenuItem
			icon={Icon}
			shortcut={shortcut}
			variant={command.destructive ? "destructive" : undefined}
			disabled={command.enabled === false}
			onClick={() => runCommand(commandId)}
			className={className}
			{...rest}
		>
			{command.label}
		</ActionMenuItem>
	);
}

export interface SpecMenuItemProps extends Omit<
	ActionMenuItemProps,
	"icon" | "shortcut" | "children" | "variant" | "onClick" | "disabled"
> {
	/**
	 * The action to render. All of label, icon, destructive, enabled,
	 * and `run` flow from here — so the menu row can't drift from what
	 * was declared in the feature's actions hook.
	 */
	spec: CommandSpec;
	/**
	 * Per-step chip array (e.g. `["⌘⇧C"]` or `["G", "L"]`). Pass
	 * `null`/`undefined` to omit the chip. Typically sourced from
	 * `useShortcutsByScope(scope)` keyed by `spec.id`, gated by whatever
	 * "is-active" predicate the feature uses.
	 */
	shortcut?: ShortcutChips | null;
	/**
	 * When `true` (default), a disabled spec still renders as a
	 * greyed-out menu row — surfaces "this action exists but you can't
	 * use it here", which is useful for discoverability in menus. Set
	 * to `false` to drop the row entirely when the spec is disabled.
	 */
	showIfDisabled?: boolean;
}

/**
 * `ActionMenu` item driven by an inline `CommandSpec`. Use when the
 * action's declaration lives alongside the caller (e.g. `useXxxActions`
 * returning a record of `CommandSpec`s) and the click surface should
 * stay synced with whatever that spec says.
 *
 * Compared to `<CommandMenuItem>`, which reads from the runtime
 * registry by id: `<SpecMenuItem>` consumes the same shape without
 * requiring the command be registered in the active scope — the
 * natural fit for per-row action menus where the caller knows the
 * spec but the registration may live elsewhere (or not at all).
 *
 * A spec with a `picker` renders as a submenu of its values.
 */
export function SpecMenuItem({
	spec,
	shortcut,
	showIfDisabled = true,
	...rest
}: SpecMenuItemProps) {
	if (spec.enabled === false && !showIfDisabled) return null;
	if (spec.picker) return <PickerSubmenu spec={spec} page={spec.picker()} />;
	return (
		<ActionMenuItem
			icon={spec.icon}
			shortcut={shortcut}
			variant={spec.destructive ? "destructive" : undefined}
			disabled={spec.enabled === false}
			onClick={() => spec.run()}
			{...rest}
		>
			{spec.label}
		</ActionMenuItem>
	);
}

function PickerSubmenu({
	spec,
	page,
}: {
	spec: CommandSpec;
	page: PickerPage;
}) {
	return (
		<ActionMenuSub
			label={spec.label}
			icon={spec.icon}
			disabled={spec.enabled === false}
		>
			<ActionMenuRadioGroup
				value={page.rows.find((row) => row.current)?.key ?? null}
				onValueChange={(key) => {
					const row = page.rows.find((candidate) => candidate.key === key);
					if (!row) throw new Error(`Unknown picker key ${key}`);
					void row.select();
				}}
				options={page.rows.map((row) => ({
					value: row.key,
					label: row.label,
					icon: row.icon,
				}))}
			/>
			{page.loadError && <PickerLoadErrorItem {...page.loadError} />}
		</ActionMenuSub>
	);
}

function PickerLoadErrorItem({ error, retry }: PickerLoadError) {
	return (
		<ActionMenuItem
			disabled={!error.retryable}
			description={error.retryable ? error.title : error.description}
			onClick={retry}
		>
			{error.retryable ? t`Retry` : error.title}
		</ActionMenuItem>
	);
}

/**
 * Inline-render a command's shortcut chip. Reads from the registry so
 * chips stay in sync with the actual binding — no drift between what
 * the UI shows and what TSH listens for.
 *
 * By default, a disabled command renders nothing — the shortcut is
 * suppressed at dispatch (`bridge.ts`), so advertising a key that does
 * nothing would mislead the user. Set `showIfDisabled={true}` if you
 * specifically want to display the intended binding (e.g. in the
 * shortcuts-sheet roster).
 */
export function CommandShortcut({
	commandId,
	className,
	showIfDisabled = false,
}: {
	commandId: CommandId;
	className?: string;
	showIfDisabled?: boolean;
}) {
	const command = useOptionalCommand(commandId);
	const chips = useCommandShortcut(commandId);
	if (!chips) return null;
	if (command?.enabled === false && !showIfDisabled) return null;
	return <KbdSequence chips={chips} className={className} />;
}

/** A combobox list row bound to a registered command, e.g. a picker's
 *  clear-all row. Renders nothing until the command registers. */
export function CommandPickerItem({
	commandId,
	value,
}: {
	commandId: CommandId;
	/** The row's value in the list items. */
	value: unknown;
}) {
	const command = useOptionalCommand(commandId);
	const runCommand = useRunCommand();
	if (!command) return null;
	return (
		<ComboboxListItem
			value={value}
			disabled={command.enabled === false}
			onClick={() => runCommand(commandId)}
			data-variant={command.destructive ? "destructive" : undefined}
			className={cn(DESTRUCTIVE_ROW, "text-muted-foreground")}
		>
			<CommandRowContent
				command={command}
				shortcut={<CommandShortcut commandId={commandId} />}
			/>
		</ComboboxListItem>
	);
}

/** The style of a command row with `data-variant="destructive"`. */
export const DESTRUCTIVE_ROW =
	"data-[variant=destructive]:text-destructive data-[variant=destructive]:data-highlighted:text-accent-foreground data-[variant=destructive]:**:[svg]:text-destructive!";

/** The content of a command row, the same in every list. */
export function CommandRowContent({
	command,
	shortcut,
}: {
	command: CommandSpec;
	shortcut: ReactNode;
}) {
	return (
		<>
			<LeadingIcon icon={command.icon} />
			<span className="truncate">{command.label}</span>
			{command.path && (
				<span className="truncate text-muted-foreground">{command.path}</span>
			)}
			<span className="ml-auto flex items-center gap-2">
				{shortcut}
				{command.picker && <ChevronRightIcon />}
			</span>
		</>
	);
}

export interface HotkeyTooltipProps extends Omit<
	ComponentProps<typeof TooltipContent>,
	"children"
> {
	commandId: CommandId;
	/** The interactive element to wrap; it becomes the tooltip trigger. */
	children: ReactElement;
	delay?: TooltipDelay;
	/** Override the registry's label, as the wrapped element does. */
	label?: string;
}

export interface CommandButtonProps extends Omit<
	ComponentProps<typeof Button>,
	"onClick" | "children" | "render"
> {
	commandId: CommandId;
	/** Render the button as icon-only. Defaults to `true` for any `icon*` size. */
	iconOnly?: boolean;
	/**
	 * Override the registry's label. The shortcut + icon still come from
	 * the registry; only the rendered text changes. Useful when the
	 * surrounding state shapes the verb ("Complete sketch" vs "Complete")
	 * but the underlying command id is the same.
	 */
	label?: string;
	/**
	 * Renders this element instead of a `Button`, with the command's
	 * `onClick`, `aria-label`, and icon/label content as its props. The
	 * element owns its own visual styling and tooltip — useful for
	 * sidebar / nav primitives that have bespoke chrome. HotkeyTooltip
	 * and destructive-variant propagation are skipped in this mode.
	 */
	render?: ReactElement;
	/**
	 * When `false` (default), a disabled command renders nothing — primary
	 * CTAs and empty-state actions then auto-hide for users without the
	 * permission to run them. Set `true` to render a disabled button
	 * instead (e.g. when the surrounding layout needs a placeholder).
	 *
	 * Menu items (`CommandMenuItem` / `SpecMenuItem`) deliberately keep
	 * the disabled-visible default: they surface "this action exists but
	 * you can't use it", which is useful for discoverability in menus
	 * but looks broken on a primary toolbar button.
	 */
	showIfDisabled?: boolean;
}

/**
 * Button driven by a registered command. Icon, label, shortcut chip,
 * destructive styling, and the hover tooltip all come from the
 * registry — a single source of truth per action. Use alongside
 * `<CommandMenuItem>` for menu entries; both read the same registry
 * entry so toolbars, menus, and the future palette stay visually
 * consistent without coordination.
 *
 * With `render`, the command's content and onClick go onto the
 * caller-provided element (e.g. `<SidebarMenuButton />`) so commands
 * integrate cleanly with chrome primitives that manage their own
 * styling.
 */
export function CommandButton({
	commandId,
	iconOnly,
	label,
	size,
	variant,
	render,
	showIfDisabled = false,
	className,
	...rest
}: CommandButtonProps) {
	const command = useOptionalCommand(commandId);
	const runCommand = useRunCommand();
	// First-paint race: the command's registrar may not have mounted its
	// useEffect yet. Branded CommandIds rule out typos at compile time,
	// so a missing command here is always transient — render nothing
	// until the store subscription triggers a re-render.
	if (!command) return null;
	if (command.enabled === false && !showIfDisabled) return null;
	const renderIconOnly = resolveIconOnly(iconOnly, size);
	const resolvedLabel = label ?? command.label;
	const ariaLabel = renderIconOnly ? resolvedLabel : undefined;

	const content = renderContent(command.icon, renderIconOnly, resolvedLabel);

	if (render) {
		return (
			<RenderedCommandButton
				render={render}
				onClick={() => runCommand(commandId)}
				disabled={command.enabled === false}
				aria-label={ariaLabel}
				className={className}
				{...rest}
			>
				{content}
			</RenderedCommandButton>
		);
	}

	const resolvedVariant = variant ?? defaultVariantFor(command, renderIconOnly);

	return (
		<HotkeyTooltip commandId={commandId} label={resolvedLabel}>
			<Button
				size={size}
				variant={resolvedVariant}
				onClick={() => runCommand(commandId)}
				disabled={command.enabled === false}
				aria-label={ariaLabel}
				className={className}
				{...rest}
			>
				{content}
			</Button>
		</HotkeyTooltip>
	);
}

function resolveIconOnly(
	iconOnly: boolean | undefined,
	size: CommandButtonProps["size"],
): boolean {
	return iconOnly ?? size?.startsWith("icon") ?? false;
}

function renderContent(
	Icon: Command["icon"],
	renderIconOnly: boolean,
	resolvedLabel: string,
) {
	return (
		<>
			{Icon ? <Icon className="size-4" /> : null}
			{renderIconOnly ? null : <span>{resolvedLabel}</span>}
		</>
	);
}

function RenderedCommandButton({
	render,
	...props
}: useRender.ComponentProps<"button">) {
	return useRender({ defaultTagName: "button", render, props });
}

function defaultVariantFor(
	command: Command,
	iconOnly: boolean,
): ButtonVariants["variant"] {
	if (command.destructive) return "destructive";
	if (iconOnly) return "ghost";
	return "default";
}

export interface CommandPropertyChipProps extends Omit<
	PropertyChipProps,
	"onEdit" | "action" | "hint" | "keyShortcuts"
> {
	/** The command that edits the property, such as a picker. */
	commandId: CommandId;
}

/**
 * A {@link PropertyChip} that runs a command on a click. The tooltip
 * shows the shortcut of the command. A disabled or missing command leaves
 * the chip read-only.
 */
export function CommandPropertyChip({
	commandId,
	...chip
}: CommandPropertyChipProps) {
	const command = useOptionalCommand(commandId);
	const runCommand = useRunCommand();
	const passive = useIsPassive();
	if (!command || command.enabled === false) return <PropertyChip {...chip} />;
	return (
		<PropertyChip
			{...chip}
			onEdit={() => runCommand(commandId)}
			action={command.label}
			keyShortcuts={passive ? undefined : commandToAriaKeyShortcuts(command)}
			hint={<CommandShortcut commandId={commandId} />}
		/>
	);
}

export interface CommandTriggerProps {
	commandId: CommandId;
	/** The value that the click changes, such as a status badge. */
	children: ReactNode;
	className?: string;
}

/**
 * Makes a value the trigger of the command that changes it, such as the
 * status badge for the status picker. The value and the command label
 * name the button. A disabled or missing command leaves the
 * value as it is.
 */
export function CommandTrigger({
	commandId,
	children,
	className,
}: CommandTriggerProps) {
	const command = useOptionalCommand(commandId);
	const runCommand = useRunCommand();
	if (!command || command.enabled === false) return children;
	return (
		<HotkeyTooltip commandId={commandId}>
			<button
				type="button"
				data-slot="command-trigger"
				onClick={() => runCommand(commandId)}
				className={cn(
					"touch-hit-area relative inline-flex cursor-pointer rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
					className,
				)}
			>
				{children}
				<span className="sr-only">{`, ${command.label}`}</span>
			</button>
		</HotkeyTooltip>
	);
}

/**
 * Wrap any interactive element to show its registered command's label
 * + shortcut on hover/focus. Falls back to rendering children alone if
 * the command hasn't registered yet (first-paint race) or has no
 * shortcut — so chrome never flickers or throws.
 */
export function HotkeyTooltip({
	commandId,
	children,
	delay,
	label,
	...contentProps
}: HotkeyTooltipProps) {
	const command = useOptionalCommand(commandId);
	const chips = useCommandShortcut(commandId);
	const passive = useIsPassive();

	if (!command) return children;

	return (
		<Tooltip>
			<TooltipTrigger
				delay={delay}
				aria-keyshortcuts={
					passive ? undefined : commandToAriaKeyShortcuts(command)
				}
				render={children}
			/>
			<TooltipContent
				{...contentProps}
				className={cn("flex items-center gap-2", contentProps.className)}
			>
				<span>{label ?? command.label}</span>
				{chips ? <KbdSequence chips={chips} /> : null}
			</TooltipContent>
		</Tooltip>
	);
}
