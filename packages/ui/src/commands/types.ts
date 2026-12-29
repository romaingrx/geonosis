import type { MessageDescriptor } from "@lingui/core";
import type { IconLike } from "../icons/types";
import type { Shortcut } from "../lib/shortcut-format";
import type { QueryErrorDisplay } from "../patterns/query-error";
import type { CommandGroup } from "./groups";

declare const CommandIdBrand: unique symbol;
/**
 * Nominal string type for command ids. The catalog derives each id
 * (`commandId`), so a typo cannot reach a component that takes one.
 */
export type CommandId = string & { readonly [CommandIdBrand]: never };

declare const ScopeIdBrand: unique symbol;
/** Nominal string type for scope ids. The catalog declares each scope. */
export type ScopeId = string & { readonly [ScopeIdBrand]: never };

/** The namespace and the scope id of the global commands. */
export const GLOBAL_NAMESPACE = "global";

/** The id of the command `name` of `namespace`. */
export function toCommandId(namespace: string, name: string): CommandId {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the one place that brands a command id.
	return `${namespace}.${name}` as CommandId;
}

/** The contexts of each declared scope, the scope's own context first. */
const SCOPE_CHAINS = new Map<string, ReadonlyArray<string>>();

/**
 * Registers a scope with the contexts of its chain. Call it through the
 * catalog (`defineCommands`), which knows the chains.
 */
export function declareScope(
	id: string,
	chain: ReadonlyArray<string>,
): ScopeId {
	const existing = SCOPE_CHAINS.get(id);
	if (existing !== undefined && existing.join(",") !== chain.join(",")) {
		throw new Error(
			`Scope "${id}" is declared twice, with different contexts.`,
		);
	}
	SCOPE_CHAINS.set(id, chain);
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the one place that brands a scope id.
	return id as ScopeId;
}

/** The contexts of `scope`'s chain, or `undefined` for an unknown scope. */
export function scopeChain(scope: ScopeId): ReadonlyArray<string> | undefined {
	return SCOPE_CHAINS.get(scope);
}

/** Used by tests to restore a clean catalog between runs. */
export function resetScopeCatalogForTests(): void {
	SCOPE_CHAINS.clear();
}

export interface Command {
	id: CommandId;
	label: string;
	/** Other words that find the command in a search, besides its label. */
	keywords?: ReadonlyArray<string>;
	icon?: IconLike;
	/** Each key runs the command. A surface with room for one key, such
	 *  as a menu item or a tooltip, shows the first. */
	shortcuts?: ReadonlyArray<Shortcut>;
	scope: ScopeId;
	/**
	 * Section of `<ShortcutsSheet>`: a module-constant `CommandGroup`.
	 * Omit to fall into the default "General" section.
	 */
	group?: CommandGroup;
	/**
	 * The name of the record that the command acts on. The palette lists
	 * the commands of one record under this name, not under their group.
	 */
	subject?: string;
	/** Where the command goes, after its label: "Settings › Preferences".
	 *  A search also finds the command by it. */
	path?: string;
	/** The palette lists the command for a search only, not on an empty
	 *  search: the pages without a shortcut. */
	searchOnly?: true;
	destructive?: boolean;
	enabled?: boolean;
	/** The catalogs that do not list the command. Its shortcuts still run. */
	hideFrom?: ReadonlyArray<CommandCatalog>;
	/** The command does not run while an overlay is open, also when it is
	 *  global (`GLOBAL_COMMANDS_RUN_OVER`). */
	onlyWithoutOverlay?: true;
	/** The command runs only from a text field. */
	onlyInTextField?: true;
	run: () => void | Promise<void>;
	/**
	 * The values that the command asks for. Set it with `pickerInput`,
	 * which also derives `run`, so a menu shows the values as a submenu.
	 * The palette opens this page on top of its commands, not `run`.
	 */
	picker?: () => PickerPage;
}

declare const SpecContextBrand: unique symbol;

/**
 * A `Command` without its scope, built by `commandSpec` from a catalog
 * command. A lane builds its actions as specs, then registers them in its
 * list and its detail scope (`useRegisterCommands`). `TContext` is the
 * context of the command, so a scope accepts only the specs of its chain.
 */
export type CommandSpec<TContext extends string = string> = Omit<
	Command,
	"scope"
> & { readonly [SpecContextBrand]?: TContext };

/**
 * A surface that lists the commands of the registry. A button or a menu
 * item names its command, so it does not read `hideFrom`.
 */
export type CommandCatalog = "palette" | "shortcuts";

export function isListedIn(
	command: Pick<Command, "hideFrom">,
	catalog: CommandCatalog,
): boolean {
	return !command.hideFrom?.includes(catalog);
}

export interface PickerItem<T> {
	value: T;
	label: string;
	icon?: IconLike;
	/** Extra words that match the item, for example a former name. */
	keywords?: ReadonlyArray<string>;
	/** Marks the value that is in use now, for example the active organization. */
	current?: boolean;
}

/** The failed load of the items of a picker. */
export interface PickerLoadError {
	error: QueryErrorDisplay;
	retry: () => void;
}

export interface PickerOptions<T> {
	/** The name of the dialog for a screen reader. */
	title: string;
	/** The visible prompt of the page, as in Linear: "Change theme to…". */
	placeholder: string;
	items: ReadonlyArray<PickerItem<T>>;
	/** The page shows it with the items that loaded, so a short list does
	 *  not look like the full choice. */
	loadError?: PickerLoadError;
	onSelect: (value: T) => void | Promise<void>;
}

/**
 * A picker item with its value bound into `select`. The `key` is its index,
 * so two items with the same label stay two rows. The `select` of the
 * current row does nothing.
 */
export interface PickerRow extends Omit<PickerItem<unknown>, "value"> {
	key: string;
	select: () => void | Promise<void>;
}

/** A picker without its value type, as the palette and the menus show it. */
export interface PickerPage {
	title: string;
	placeholder: string;
	rows: ReadonlyArray<PickerRow>;
	loadError?: PickerLoadError;
}

/** The static part of a command. */
export interface CommandDef {
	/** Each key runs the command. A menu item or a tooltip shows the first. */
	readonly keys?: ReadonlyArray<Shortcut>;
	/** Give it when the label does not change with the scope. */
	readonly label?: MessageDescriptor;
	readonly icon?: IconLike;
	/** Defaults to the group of the scope. */
	readonly group?: CommandGroup;
	readonly destructive?: boolean;
	readonly hideFrom?: ReadonlyArray<CommandCatalog>;
	/** The command does not run while an overlay is open. */
	readonly onlyWithoutOverlay?: true;
	/** The command runs only from a text field. A command of the page can
	 *  then use the same key, and it does not run from a text field. */
	readonly onlyInTextField?: true;
	/**
	 * One command for each slot: the registration gives a `slot`, and the
	 * command takes the key at the index of its slot (the tab digits). A
	 * slot without an index has no key (a page in the palette).
	 */
	readonly perKey?: true;
}

/** The root context. Its commands run on every page. */
export type GlobalContext = typeof GLOBAL_NAMESPACE;

declare const ContextBrand: unique symbol;

/** A command of the catalog, before a scope binds it. */
export interface CommandRef<
	TContext extends string,
	TDef extends CommandDef = CommandDef,
> {
	readonly name: string;
	readonly def: TDef;
	/** Covariant, so a ref of a context fits any chain that holds the context. */
	readonly [ContextBrand]: TContext;
}

/**
 * One group's worth of registered commands, as returned by
 * `useGroupedCommands`. Ungrouped commands fall into
 * `DEFAULT_COMMAND_GROUP`.
 */
export interface CommandGroupSection {
	group: CommandGroup;
	commands: Command[];
}
