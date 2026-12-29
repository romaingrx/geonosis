import { i18n } from "@geonosis/i18n";
import type { MessageDescriptor } from "@lingui/core";
import type { IconLike } from "../icons/types";
import { type Shortcut, shortcutStepIds } from "../lib/shortcut-format";
import { GEONOSIS_COMMAND_DEFS } from "./chrome-commands";
import { CatalogError } from "./errors";
import type { CommandGroup } from "./groups";
import {
	type Command,
	type CommandDef,
	type CommandId,
	type CommandRef,
	type CommandSpec,
	declareScope,
	GLOBAL_NAMESPACE,
	type GlobalContext,
	type PickerPage,
	type ScopeId,
	toCommandId,
} from "./types";

interface ContextSpec<TContext extends string> {
	/** The context whose commands are also live with the commands of this one. */
	readonly extends: TContext;
	readonly commands: Readonly<Record<string, CommandDef>>;
}

type CatalogSpec<T> = {
	readonly [C in keyof T]: C extends GlobalContext
		? { readonly commands: Readonly<Record<string, CommandDef>> }
		: ContextSpec<Exclude<keyof T | GlobalContext, C> & string>;
} & { readonly global: unknown };

type Ancestors<T, C> = T[C & keyof T] extends {
	readonly extends: infer P extends string;
}
	? P extends GlobalContext
		? never
		: P | Ancestors<T, P>
	: never;

/**
 * The contexts whose commands a scope of context `C` registers. A global
 * command registers only in the global scope.
 */
type ScopeContexts<T, C extends keyof T> = C extends GlobalContext
	? GlobalContext
	: C | Ancestors<T, C>;

type ChromeDefs = typeof GEONOSIS_COMMAND_DEFS;

type CatalogRefs<T> = {
	readonly [C in keyof T]: {
		readonly [N in keyof CommandsOf<T, C>]: CommandRef<
			C & string,
			Extract<CommandsOf<T, C>[N], CommandDef>
		>;
	};
};

type CommandsOf<T, C extends keyof T> = C extends GlobalContext
	? (T[C] extends { readonly commands: infer M } ? M : never) & ChromeDefs
	: T[C] extends { readonly commands: infer M }
		? M
		: never;

/** What a registration gives besides the definition. */
export type CommandInput<TDef extends CommandDef> = {
	run: () => void | Promise<void>;
	enabled?: boolean;
	/** The name of the record that the command acts on (see `Command`). */
	subject?: string;
	path?: string;
	searchOnly?: true;
	/** Other words that find the command in a search, besides its label. */
	keywords?: ReadonlyArray<string>;
	picker?: () => PickerPage;
	/** Give it when the icon changes with the registration. */
	icon?: IconLike;
} & (TDef extends { readonly label: MessageDescriptor }
	? { label?: string }
	: { label: string }) &
	(TDef extends { readonly perKey: true }
		? {
				/** `index` picks the key of the slot. A slot without a key
				 *  runs from the palette only. */
				slot: { name: string; index?: number };
			}
		: { slot?: never });

declare const NamespaceBrand: unique symbol;

/**
 * The names of a set of commands that share one id prefix: a feature, or
 * an entity lane with its list and detail scopes. `TContexts` are the
 * contexts whose commands it accepts. The type is contravariant in them,
 * so a namespace that accepts more contexts fits where fewer are needed.
 */
export interface CommandNamespace<TContexts extends string> {
	readonly namespace: string;
	readonly group: CommandGroup | undefined;
	readonly [NamespaceBrand]?: (contexts: TContexts) => void;
}

/** A scope, with the contexts whose commands it registers. */
export interface Scope<
	TContexts extends string,
> extends CommandNamespace<TContexts> {
	readonly id: ScopeId;
}

export interface Catalog<T> {
	readonly commands: CatalogRefs<T>;
	/** The scope of the global commands, active on every page. */
	readonly global: Scope<GlobalContext>;
	/** Declares a scope of `context`. */
	scope<C extends Exclude<keyof T, GlobalContext> & string>(
		id: string,
		options: { namespace: string; context: C; group?: CommandGroup },
	): Scope<ScopeContexts<T, C>>;
	/**
	 * A namespace that builds the specs of several scopes, for example the
	 * list and the detail scope of a lane.
	 */
	namespace<C extends Exclude<keyof T, GlobalContext> & string>(
		namespace: string,
		options: { contexts: ReadonlyArray<C>; group?: CommandGroup },
	): CommandNamespace<ScopeContexts<T, C>>;
}

/** `ScopeContexts` of a context of `TCatalog`. */
export type CatalogContexts<TCatalog, C extends string> =
	TCatalog extends Catalog<infer T> ? ScopeContexts<T, C & keyof T> : never;

/** The id of a command in `namespace`. */
export function commandId<TContexts extends string>(
	namespace: CommandNamespace<TContexts>,
	command: CommandRef<TContexts>,
	slot?: string,
): CommandId {
	const name = slot === undefined ? command.name : `${command.name}.${slot}`;
	return toCommandId(namespace.namespace, name);
}

/** A command of `namespace`, for `useRegisterCommands` or a menu. */
export function commandSpec<
	TContexts extends string,
	TContext extends TContexts,
	TDef extends CommandDef,
>(
	namespace: CommandNamespace<TContexts>,
	command: CommandRef<TContext, TDef>,
	{ label, icon, slot, ...input }: CommandInput<TDef>,
): CommandSpec<TContext> {
	const { def } = command;
	const resolvedLabel =
		label ?? (def.label === undefined ? undefined : i18n._(def.label));
	if (resolvedLabel === undefined) {
		throw new CatalogError(`Command "${command.name}" needs a label.`);
	}
	return {
		...input,
		id: commandId(namespace, command, slot?.name),
		label: resolvedLabel,
		icon: icon ?? def.icon,
		group: def.group ?? namespace.group,
		destructive: def.destructive,
		hideFrom: def.hideFrom,
		onlyWithoutOverlay: def.onlyWithoutOverlay,
		onlyInTextField: def.onlyInTextField,
		shortcuts: shortcutsOf(def, slot),
	};
}

/** A command of `scope`, for `useRegisterCommand`. */
export function scopeCommand<
	TContexts extends string,
	TContext extends TContexts,
	TDef extends CommandDef,
>(
	scope: Scope<TContexts>,
	command: CommandRef<TContext, TDef>,
	input: CommandInput<TDef>,
): Command {
	return { ...commandSpec(scope, command, input), scope: scope.id };
}

const SLOT_KEYS = new WeakMap<CommandDef, ReadonlyArray<Shortcut>[]>();

/** Keeps one array for each slot, so a render passes the same keys. */
function shortcutsOf(
	def: CommandDef,
	slot: { index?: number } | undefined,
): ReadonlyArray<Shortcut> | undefined {
	if (slot === undefined) return def.keys;
	const { index } = slot;
	if (index === undefined) return undefined;
	let slots = SLOT_KEYS.get(def);
	if (slots === undefined) {
		slots = (def.keys ?? []).map((key) => [key]);
		SLOT_KEYS.set(def, slots);
	}
	return slots[index] ?? [];
}

/**
 * The commands of an app, in contexts. A context is a kind of scope, for
 * example the list of an entity. A scope of a context registers the
 * commands of the context and of the contexts that it extends, up to the
 * global context, whose commands only the global scope registers.
 *
 * Adds the commands of `@geonosis/ui` to the global context. Throws when
 * two commands of one chain share a key, or when a single key of a chain
 * is the first step of a chord.
 */
export function defineCommands<const T extends CatalogSpec<T>>(
	spec: T,
): Catalog<T> {
	const contexts = withChromeCommands(spec);
	for (const name of Object.keys(contexts)) checkChain(contexts, name);
	const commands = Object.fromEntries(
		Object.entries(contexts).map(([context, { commands: defs }]) => [
			context,
			Object.fromEntries(
				Object.entries(defs).map(([name, def]) => [name, { name, def }]),
			),
		]),
	);
	return {
		// oxlint-disable-next-line assertions/no-escape-assertion, typescript/no-unsafe-type-assertion -- Object.fromEntries loses the per-key types of T.
		commands: commands as unknown as CatalogRefs<T>,
		global: {
			id: declareScope(GLOBAL_NAMESPACE, [GLOBAL_NAMESPACE]),
			namespace: GLOBAL_NAMESPACE,
			group: undefined,
		},
		scope: (id, { namespace, context, group }) => ({
			id: declareScope(id, chainOf(contexts, context)),
			namespace,
			group,
		}),
		namespace: (namespace, { group }) => ({ namespace, group }),
	};
}

type CatalogShape = Readonly<
	Record<
		string,
		{
			readonly extends?: string;
			readonly commands: Readonly<Record<string, CommandDef>>;
		}
	>
>;

function withChromeCommands(spec: CatalogShape): CatalogShape {
	const global = spec[GLOBAL_NAMESPACE];
	if (global === undefined || global.extends !== undefined) {
		throw new CatalogError(
			`A catalog needs a "${GLOBAL_NAMESPACE}" context that extends no context.`,
		);
	}
	for (const name of Object.keys(GEONOSIS_COMMAND_DEFS)) {
		if (Object.hasOwn(global.commands, name)) {
			throw new CatalogError(
				`The global command "${name}" is a command of @geonosis/ui.`,
			);
		}
	}
	return {
		...spec,
		[GLOBAL_NAMESPACE]: {
			commands: { ...GEONOSIS_COMMAND_DEFS, ...global.commands },
		},
	};
}

/** The contexts of `context`'s chain, `context` first. */
function chainOf(contexts: CatalogShape, context: string): string[] {
	const chain: string[] = [];
	for (
		let current: string | undefined = context;
		current !== undefined;
		current = contexts[current]?.extends
	) {
		if (contexts[current] === undefined) {
			throw new CatalogError(
				`Context "${context}" extends a missing context "${current}".`,
			);
		}
		if (chain.includes(current)) {
			throw new CatalogError(
				`Context "${context}" extends itself through "${current}".`,
			);
		}
		chain.push(current);
	}
	if (chain.at(-1) !== GLOBAL_NAMESPACE) {
		throw new CatalogError(
			`Context "${context}" does not extend the "${GLOBAL_NAMESPACE}" context.`,
		);
	}
	return chain;
}

function clashKey(
	command: string,
	{ onlyInTextField }: CommandDef,
	steps: ReadonlyArray<string>,
): string {
	const key = steps.join(" ");
	if (!onlyInTextField) return key;
	if (/Control|Meta/u.test(key)) {
		throw new CatalogError(
			`"${command}" runs only in a text field, but a page command with "Mod" also runs there.`,
		);
	}
	return `${key} in a text field`;
}

function checkChain(contexts: CatalogShape, context: string): void {
	const names = new Map<string, string>();
	const bound = new Map<string, string>();
	const singleKeys = new Map<string, string>();
	const chordPrefixes = new Set<string>();
	for (const current of chainOf(contexts, context)) {
		for (const [name, def] of Object.entries(
			contexts[current]?.commands ?? {},
		)) {
			const command = `${current}.${name}`;
			const sameName = names.get(name);
			if (sameName !== undefined) {
				throw new CatalogError(
					`"${sameName}" and "${command}" have one name, so they get one id in "${context}".`,
				);
			}
			names.set(name, command);
			for (const shortcut of def.keys ?? []) {
				const steps = shortcutStepIds(shortcut);
				const key = clashKey(command, def, steps);
				const existing = bound.get(key);
				if (existing !== undefined) {
					throw new CatalogError(
						`Shortcut "${key}" is bound by both "${existing}" and "${command}", which are live together in "${context}".`,
					);
				}
				bound.set(key, command);
				const [first] = steps;
				if (first === undefined) continue;
				if (steps.length === 1) singleKeys.set(first, command);
				else chordPrefixes.add(first);
			}
		}
	}
	for (const [key, command] of singleKeys) {
		if (chordPrefixes.has(key)) {
			throw new CatalogError(
				`Shortcut "${key}" of "${command}" starts a chord in "${context}", so it cannot be a single key.`,
			);
		}
	}
}
