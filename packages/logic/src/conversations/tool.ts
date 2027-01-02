import type { AtifAction, AtifContent } from "@geonosis/api/types";

/** What a tool did, in words that every harness shares. */
export type Act =
	| { kind: "ran"; command: string }
	| { kind: "read"; path: string }
	| { kind: "changed"; path: string }
	| { kind: "followed"; skill: string }
	/** ATIF has no common word for it, so it keeps the name of the harness. */
	| { kind: "used"; tool: string };

export type ToolState = "running" | "done" | "failed" | "stopped";

export interface Tool {
	kind: "tool";
	id: string;
	act: Act;
	state: ToolState;
	input: string;
	output: string;
	/** Parts of the result that are not text, such as a picture. */
	otherParts: number;
}

const inFolder = (path: string, folder: string | undefined) =>
	folder !== undefined && path.startsWith(`${folder}/`)
		? path.slice(folder.length + 1)
		: path;

function actOf(
	{ name, canonical }: AtifAction,
	folder: string | undefined,
): Act {
	if (!canonical) return { kind: "used", tool: name ?? "" };
	if ("shell_command" in canonical)
		return { kind: "ran", command: canonical.shell_command.command };
	if ("file_read" in canonical)
		return { kind: "read", path: inFolder(canonical.file_read.path, folder) };
	if ("file_write" in canonical)
		return {
			kind: "changed",
			path: inFolder(canonical.file_write.path, folder),
		};
	return { kind: "followed", skill: canonical.skill_activate.skill_name };
}

/** Text stays as it is, because in JSON its lines run together. */
function argumentText([name, value]: [string, unknown]): string {
	if (typeof value !== "string") return `${name}: ${JSON.stringify(value)}`;
	return value.includes("\n") ? `${name}:\n${value}` : `${name}: ${value}`;
}

function inputOf({ arguments: given, canonical }: AtifAction): string {
	if (canonical && "shell_command" in canonical)
		return canonical.shell_command.command;
	return Object.entries(given ?? {})
		.map((argument) => argumentText(argument))
		.join("\n");
}

/** A large output comes in pieces, which can end inside a line. */
function joinOutputs(
	earlier: ReadonlyArray<AtifContent> = [],
	later: ReadonlyArray<AtifContent> = [],
): Array<AtifContent> {
	const last = earlier.at(-1);
	const [first, ...rest] = later;
	return last && first && "text" in last && "text" in first
		? [...earlier.slice(0, -1), { text: last.text + first.text }, ...rest]
		: [...earlier, ...later];
}

/** A result comes later than its call, and only says what is new. */
export function mergeActions(call: AtifAction, result: AtifAction): AtifAction {
	return {
		...call,
		name: result.name ?? call.name,
		arguments: result.arguments ?? call.arguments,
		canonical: result.canonical ?? call.canonical,
		errored: result.errored ?? call.errored,
		end_time: result.end_time ?? call.end_time,
		output: joinOutputs(call.output, result.output),
	};
}

function stateOf(action: AtifAction, isOver: boolean): ToolState {
	if (action.errored === true) return "failed";
	if (action.end_time) return "done";
	return isOver ? "stopped" : "running";
}

export function toolOf(
	action: AtifAction,
	folder: string | undefined,
	isOver: boolean,
): Tool {
	const output = action.output ?? [];
	const texts = output.flatMap((part) => ("text" in part ? [part.text] : []));
	return {
		kind: "tool",
		id: action.action_id,
		act: actOf(action, folder),
		state: stateOf(action, isOver),
		input: inputOf(action),
		output: texts.join("\n"),
		otherParts: output.length - texts.length,
	};
}
