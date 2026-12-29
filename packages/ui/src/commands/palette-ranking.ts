import { i18n } from "@geonosis/i18n";
import {
	containsEveryWord,
	LOOSE_MATCH_SCORE,
	MIN_MATCH_SCORE,
	type Ranked,
	rankBySearch,
	type SearchText,
	searchWords,
} from "../lib/command-filter";
import { COMMAND_GROUPS, type CommandGroup } from "./groups";
import type { PaletteRecord } from "./palette-types";
import {
	type CommandGroupSection,
	type CommandSpec,
	isListedIn,
	type Command as RegisteredCommand,
	type PickerRow,
	type ScopeId,
} from "./types";

export type PaletteItem =
	| {
			kind: "command";
			key: string;
			command: CommandSpec;
			/** Whether the row shows the key of the registered command. */
			shortcut: boolean;
	  }
	| {
			kind: "value";
			key: string;
			row: PickerRow;
			/** On a page of commands, the picker that the value belongs to. */
			command?: CommandSpec;
			iconSlot: boolean;
			digit?: string;
	  }
	| { kind: "record"; key: string; record: PaletteRecord };

export interface PaletteSection {
	key: string;
	heading?: string;
	/** The heading is the context line of the palette, so only a screen
	 *  reader reads it above the rows. */
	headingHidden?: boolean;
	items: PaletteItem[];
}

/**
 * The commands of a record come under its name, then the other commands
 * of the context (the page), then the global commands. The records of the
 * search come after the commands of an equal match.
 */
export const TIER = { records: -1, global: 0, context: 1, subject: 2 } as const;
type Tier = (typeof TIER)[keyof typeof TIER];
type CommandTier = Exclude<Tier, typeof TIER.records>;

/** The commands of one heading, before the search ranks them. */
export interface CommandSection {
	key: string;
	heading: string;
	commands: ReadonlyArray<CommandSpec>;
	tier: CommandTier;
}

/** A section with its best score, before the sections are ordered. */
export interface ScoredSection extends PaletteSection {
	best: number;
	tier: Tier;
}

/**
 * A loose match on the name of a picker also finds each of its values.
 * The palette shows only this number of them, so that they do not push
 * the better matches down.
 */
const LOOSE_VALUES_PER_PICKER = 3;

export const isPaletteListed = (command: CommandSpec): boolean =>
	command.enabled !== false && isListedIn(command, "palette");

/**
 * The score of a row that holds each word of a multi-word search, but
 * does not match the whole search. It ranks below each match of the
 * whole search.
 */
const WORD_MATCH_SCORE = MIN_MATCH_SCORE / 2;

/**
 * The order of the groups on an empty search. The groups that it does not
 * name come between the two lists, in the order of registration.
 */
const GROUP_ORDER: {
	first: ReadonlyArray<CommandGroup>;
	last: ReadonlyArray<CommandGroup>;
} = {
	first: [COMMAND_GROUPS.Navigation, COMMAND_GROUPS.Create],
	last: [COMMAND_GROUPS.Help],
};

/** Negative for the first groups, 0 for the others, positive for the last. */
function groupPosition(group: CommandGroup): number {
	const first = GROUP_ORDER.first.indexOf(group);
	return first === -1
		? GROUP_ORDER.last.indexOf(group) + 1
		: first - GROUP_ORDER.first.length;
}

/** The live commands, under their record or their group. */
export function commandSections(
	groups: ReadonlyArray<CommandGroupSection>,
	globalScope: ScopeId | undefined,
): CommandSection[] {
	const bySubject = new Map<string, RegisteredCommand[]>();
	const sections: CommandSection[] = [];
	const ordered = groups.toSorted(
		(a, b) => groupPosition(a.group) - groupPosition(b.group),
	);
	for (const { group, commands } of ordered) {
		const ungrouped: RegisteredCommand[] = [];
		for (const c of commands) {
			if (!isPaletteListed(c)) continue;
			if (c.subject === undefined) ungrouped.push(c);
			else bySubject.set(c.subject, [...(bySubject.get(c.subject) ?? []), c]);
		}
		sections.push({
			key: `group:${group.id}`,
			heading: i18n._(group.label),
			commands: ungrouped,
			tier: ungrouped.some((c) => c.scope !== globalScope)
				? TIER.context
				: TIER.global,
		});
	}
	for (const [subject, commands] of bySubject) {
		sections.push({
			key: `${SUBJECT_KEY}${subject}`,
			heading: subject,
			commands,
			tier: TIER.subject,
		});
	}
	return sections;
}

/** A command, or one value of a picker command as "Command › Value". */
interface PaletteEntry {
	command: CommandSpec;
	row?: PickerRow;
}

/** Ranks the commands of each section. Drops the sections without a match. */
export function scoreCommandSections(
	sections: ReadonlyArray<CommandSection>,
	search: string,
	{ shortcuts }: { shortcuts: boolean },
): ScoredSection[] {
	return sections
		.map(({ key, heading, commands, tier }) => {
			const entries = withPickerValues(
				search.trim() === "" ? commands.filter((c) => !c.searchOnly) : commands,
				search,
			);
			const whole = rankBySearch(entries, search, entryText);
			const ranked = [
				...capLooseValues(whole),
				...wordMatches(entries, whole, search),
			];
			return {
				key,
				heading,
				tier,
				best: ranked[0]?.score ?? 0,
				items: ranked.map(({ item: { command, row } }): PaletteItem =>
					row
						? {
								kind: "value",
								key: `${command.id}:${row.key}`,
								row,
								command,
								iconSlot: true,
							}
						: {
								kind: "command",
								key: command.id,
								command,
								shortcut: shortcuts,
							},
				),
			};
		})
		.filter(({ best }) => best > 0);
}

/**
 * The records of the search, in the order of the server. The section
 * ranks by its best match on a name, so a record whose name starts with
 * a word of the search comes before a loose match on a command. The
 * server can match a field that the row does not show, so each record
 * counts as a match.
 */
export function scoreRecordSection(
	records: ReadonlyArray<PaletteRecord>,
	search: string,
	heading: string,
): ScoredSection | null {
	if (records.length === 0) return null;
	const [best] = rankBySearch(records, search, (record) => ({
		value: record.label,
		keywords: record.description === null ? [] : [record.description],
	}));
	return {
		key: "records",
		heading,
		tier: TIER.records,
		best: Math.max(best?.score ?? 0, MIN_MATCH_SCORE),
		items: records.map((record) => ({
			kind: "record",
			key: `record:${record.key}`,
			record,
		})),
	};
}

/**
 * Best match first. On a tie, as for an empty search, the higher tier
 * first, then the order of the input (`GROUP_ORDER` for the groups).
 */
export function orderSections(
	sections: ReadonlyArray<ScoredSection>,
): PaletteSection[] {
	return sections
		.toSorted((a, b) => b.best - a.best || b.tier - a.tier)
		.map(({ best: _best, tier: _tier, ...section }) => section);
}

/**
 * The context line names the one record under the palette while its
 * commands come first. Its section then shows no heading. Below another
 * section, its rows keep their heading, so they do not look like rows of
 * that section.
 */
export function withContext(sections: ReadonlyArray<PaletteSection>): {
	context: string | undefined;
	sections: PaletteSection[];
} {
	const [first, ...rest] = sections;
	const subjects = sections.filter(({ key }) => key.startsWith(SUBJECT_KEY));
	if (!first || subjects.length !== 1 || subjects[0] !== first)
		return { context: undefined, sections: [...sections] };
	return {
		context: first.heading,
		sections: [{ ...first, headingHidden: true }, ...rest],
	};
}

const SUBJECT_KEY = "subject:";

function entryText({ command, row }: PaletteEntry): SearchText {
	return row
		? { value: row.label, keywords: [command.label, ...(row.keywords ?? [])] }
		: {
				value: command.label,
				keywords:
					command.path === undefined
						? command.keywords
						: [...(command.keywords ?? []), command.path],
			};
}

/**
 * For a search of more words, the entries that hold each word, in any
 * order, and that the whole search did not find: "members organization"
 * finds "Organization members".
 */
function wordMatches(
	entries: ReadonlyArray<PaletteEntry>,
	found: ReadonlyArray<Ranked<PaletteEntry>>,
	search: string,
): Ranked<PaletteEntry>[] {
	const words = searchWords(search);
	if (words.length < 2) return [];
	const foundEntries = new Set(found.map(({ item }) => item));
	return entries
		.filter(
			(entry) =>
				!foundEntries.has(entry) && containsEveryWord(entryText(entry), words),
		)
		.map((item) => ({ item, score: WORD_MATCH_SCORE }));
}

/** A search also lists the values of each picker, as Linear does. */
function withPickerValues(
	commands: ReadonlyArray<CommandSpec>,
	search: string,
): PaletteEntry[] {
	const entries: PaletteEntry[] = commands.map((command) => ({ command }));
	if (search.trim() === "") return entries;
	for (const command of commands) {
		for (const row of command.picker?.().rows ?? [])
			entries.push({ command, row });
	}
	return entries;
}

/** Keeps the first values of each picker that match only loosely. */
function capLooseValues<T extends { item: PaletteEntry; score: number }>(
	ranked: ReadonlyArray<T>,
): T[] {
	const shown = new Map<string, number>();
	return ranked.filter(({ item: { command, row }, score }) => {
		if (!row || score > LOOSE_MATCH_SCORE) return true;
		const count = shown.get(command.id) ?? 0;
		shown.set(command.id, count + 1);
		return count < LOOSE_VALUES_PER_PICKER;
	});
}
