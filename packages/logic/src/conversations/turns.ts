import type {
	AtifAction,
	AtifContent,
	AtifEvent,
	AtifExtension,
	AtifRecord,
	AtifStep,
} from "@geonosis/api/types";
import { mergeActions, type Tool, toolOf } from "./tool";

export interface Words {
	/** `told` is what the harness gave to the agent, `shortened` stands where it
	 *  replaced the past by a summary, and `unknown` is a record as it came. */
	kind: "said" | "thought" | "told" | "shortened" | "unknown";
	id: string;
	text: string;
}

export type Step = Words | Tool;

/** How often an agent did what. A file counts once. */
export interface Tally {
	read: number;
	changed: number;
	ran: number;
	used: number;
	failed: number;
}

/** What an agent did for its task or for one message, until the next one. */
export interface Turn {
	id: string;
	/** What a person wrote while the agent worked. Undefined for the first turn. */
	message: string | undefined;
	steps: ReadonlyArray<Step>;
	tally: Tally;
	/** The last words of a turn that is over. */
	answer: Words | undefined;
	startedAt: string;
	/** Undefined while the agent works on it. */
	endedAt: string | undefined;
}

/** The result of a tool can come much later than its place. */
type Entry = Words | { kind: "call"; id: string };

interface Draft {
	id: string;
	message: string | undefined;
	entries: Entry[];
	startedAt: string;
	endedAt: string;
}

/** What a part that is no text says. A file itself would be too long. */
function otherText(part: AtifContent): string | undefined {
	if ("data" in part) return JSON.stringify(part.data, null, 2);
	return "source" in part ? part.source.media_type : undefined;
}

const textOf = (parts: ReadonlyArray<AtifContent> = []) =>
	parts
		.flatMap((part) => ("text" in part ? part.text : (otherText(part) ?? [])))
		.join("\n\n");

function wordsOf(
	{ source, content = [], compaction }: AtifStep,
	id: string,
): ReadonlyArray<Words> {
	if (compaction)
		return compaction.summary
			? [{ kind: "shortened", id, text: compaction.summary }]
			: [];
	return content.flatMap((part, index): Words[] => {
		const partId = `${id}/${index}`;
		if ("text" in part)
			return [
				{
					kind: source === "agent" ? "said" : "told",
					id: partId,
					text: part.text,
				},
			];
		// A provider can hide what its model thought.
		if ("reasoning" in part)
			return part.reasoning.text
				? [{ kind: "thought", id: partId, text: part.reasoning.text }]
				: [];
		const other = otherText(part);
		return other === undefined
			? []
			: [{ kind: "unknown", id: partId, text: other }];
	});
}

type Known =
	| { kind: "event"; at: string; trajectory: string; event: AtifEvent }
	| { kind: "unknown"; at: string; words: Words };

/** What a harness notes for itself, and the mark of core after the last record. */
const SILENT: ReadonlySet<unknown> = new Set(["bookkeeping", "end"]);

function unknownWords({ data }: AtifExtension, index: number): Words[] {
	return SILENT.has(data["kind"])
		? []
		: [
				{
					kind: "unknown",
					id: `record/${index}`,
					text: JSON.stringify(data, null, 2),
				},
			];
}

/** From old to new. The work of a subagent can stand before the call that started it. */
function inOrder(records: ReadonlyArray<AtifRecord>): ReadonlyArray<Known> {
	// The harness can note something before its first event.
	let at =
		records.find((record) => record.type === "event")?.event.timestamp ?? "";
	const latest = new Map<string, string>();
	const known = records.flatMap((record, index): Known[] => {
		switch (record.type) {
			case "meta":
				return [];
			case "event": {
				const { event, trajectory_id: trajectory } = record;
				// A message has the time when it came, not when the agent read it.
				at = later(latest.get(trajectory), event.timestamp);
				latest.set(trajectory, at);
				return [{ kind: "event", at, trajectory, event }];
			}
			case "extension":
				return unknownWords(record.extension, index).map((words) => ({
					kind: "unknown",
					at,
					words,
				}));
			default:
				return record satisfies never;
		}
	});
	return known.toSorted((a, b) => time(a.at) - time(b.at));
}

const time = (at: string) => Date.parse(at) || 0;

const later = (before: string | undefined, at: string) =>
	before !== undefined && time(before) > time(at) ? before : at;

function tallyOf(steps: ReadonlyArray<Step>): Tally {
	const tools = steps.filter((step) => step.kind === "tool");
	const files = (kind: "read" | "changed") =>
		new Set(tools.flatMap(({ act }) => (act.kind === kind ? [act.path] : [])))
			.size;
	const count = (test: (tool: Tool) => boolean) =>
		tools.filter((tool) => test(tool)).length;
	return {
		read: files("read"),
		changed: files("changed"),
		ran: count(({ act }) => act.kind === "ran"),
		used: count(({ act }) => act.kind === "used" || act.kind === "followed"),
		failed: count(({ state }) => state === "failed"),
	};
}

class Reader {
	readonly #drafts: Draft[] = [];
	readonly #actions = new Map<string, AtifAction>();
	readonly #subagents = new Set<string>();
	#folder: string | undefined;
	#hasTask = false;

	read(item: Known) {
		if (item.kind === "event")
			this.#readEvent(item.trajectory, item.event, item.at);
		else this.#current(item.words.id, item.at).entries.push(item.words);
	}

	turns(isOver: boolean): ReadonlyArray<Turn> {
		return this.#drafts.map((draft, index) =>
			this.#turn(draft, isOver || index < this.#drafts.length - 1),
		);
	}

	#readEvent(id: string, event: AtifEvent, at: string) {
		const { event_id } = event;
		if ("trajectory" in event) {
			const { parent_trajectory_id, environments } = event.trajectory;
			if (parent_trajectory_id) this.#subagents.add(id);
			this.#folder ??= environments?.[0]?.cwd;
		} else if ("action" in event) {
			this.#current(event_id, at);
			this.#keep(event.action);
		} else if (this.#isOfPerson(id, event.step)) {
			this.#open(event_id, at, textOf(event.step.content));
		} else {
			this.#readStep(event.step, event_id, at);
		}
	}

	/** The first words to the agent are its task, which no person wrote. */
	#isOfPerson(id: string, { source }: AtifStep): boolean {
		if (source !== "user" || this.#subagents.has(id)) return false;
		const hadTask = this.#hasTask;
		this.#hasTask = true;
		return hadTask;
	}

	#readStep(step: AtifStep, id: string, at: string) {
		const { entries } = this.#current(id, at);
		entries.push(...wordsOf(step, id));
		for (const call of step.actions ?? [])
			if (this.#keep(call)) entries.push({ kind: "call", id: call.action_id });
	}

	#open(id: string, at: string, message?: string): Draft {
		const draft = { id, message, entries: [], startedAt: at, endedAt: at };
		this.#drafts.push(draft);
		return draft;
	}

	#current(id: string, at: string): Draft {
		const draft = this.#drafts.at(-1) ?? this.#open(id, at);
		draft.endedAt = at;
		return draft;
	}

	/** Tells if the action is new. */
	#keep(action: AtifAction): boolean {
		const before = this.#actions.get(action.action_id);
		this.#actions.set(
			action.action_id,
			before ? mergeActions(before, action) : action,
		);
		return before === undefined;
	}

	#turn(draft: Draft, isOver: boolean): Turn {
		const { id, message, entries, startedAt, endedAt } = draft;
		const steps = entries.flatMap((entry): Step[] => {
			if (entry.kind !== "call") return [entry];
			const action = this.#actions.get(entry.id);
			return action ? [toolOf(action, this.#folder, isOver)] : [];
		});
		const last = steps.at(-1);
		const answer = isOver && last?.kind === "said" ? last : undefined;
		return {
			id,
			message,
			steps: answer ? steps.slice(0, -1) : steps,
			tally: tallyOf(steps),
			answer,
			startedAt,
			endedAt: isOver ? endedAt : undefined,
		};
	}
}

/** What the agent does now: a tool that still runs, or else the last step. */
export const currentStep = (steps: ReadonlyArray<Step>): Step | undefined =>
	steps.findLast((step) => step.kind === "tool" && step.state === "running") ??
	steps.at(-1);

/** Turns the ATIF records of a run into what a person reads, whatever the harness. */
export function turnsOf(
	records: ReadonlyArray<AtifRecord>,
	/** Nothing comes after these records. */
	isOver: boolean,
): ReadonlyArray<Turn> {
	const reader = new Reader();
	for (const item of inOrder(records)) reader.read(item);
	return reader.turns(isOver);
}
