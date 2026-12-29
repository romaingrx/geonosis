import {
	commandId,
	commandSpec,
	defineCommands,
	scopeCommand,
} from "@geonosis/ui/commands/catalog";
import { CatalogError } from "@geonosis/ui/commands/errors";
import { scopeChain } from "@geonosis/ui/commands/types";
import { describe, expect, it } from "vitest";

const run = () => {};

const catalogWith = (key: "Escape" | "Mod+J") =>
	defineCommands({
		global: { commands: { leave: { keys: [key], onlyInTextField: true } } },
	});

describe("defineCommands", () => {
	it("returns a reference for each command, with the ui commands in global", () => {
		const catalog = defineCommands({
			global: { commands: { feedback: { keys: ["Shift+F"] } } },
			list: { extends: "global", commands: { create: { keys: ["C"] } } },
		});
		expect(catalog.commands.list.create).toEqual({
			name: "create",
			def: { keys: ["C"] },
		});
		expect(catalog.commands.global.palette.def.keys).toEqual(["Mod+K"]);
	});

	it("declares each scope with the chain of its context", () => {
		const catalog = defineCommands({
			global: { commands: {} },
			record: { extends: "global", commands: {} },
			list: { extends: "record", commands: {} },
		});
		const scope = catalog.scope("catalog:list", {
			namespace: "catalog",
			context: "list",
		});
		expect(scopeChain(scope.id)).toEqual(["list", "record", "global"]);
		expect(scopeChain(catalog.global.id)).toEqual(["global"]);
	});

	it("lets two contexts that are never live together share a key", () => {
		expect(() =>
			defineCommands({
				global: { commands: {} },
				profile: { extends: "global", commands: { addEmail: { keys: ["C"] } } },
				passkeys: {
					extends: "global",
					commands: { newPasskey: { keys: ["C"] } },
				},
			}),
		).not.toThrow();
	});

	it("rejects a key that a context shares with a context that it extends", () => {
		expect(() =>
			defineCommands({
				global: { commands: { feedback: { keys: ["Shift+F"] } } },
				detail: { extends: "global", commands: { edit: { keys: ["E"] } } },
				caseDetail: {
					extends: "detail",
					commands: { flag: { keys: ["Shift+F"] } },
				},
			}),
		).toThrow(
			new CatalogError(
				'Shortcut "Shift+F" is bound by both "caseDetail.flag" and "global.feedback", which are live together in "caseDetail".',
			),
		);
	});

	it("rejects a key of a ui command", () => {
		expect(() =>
			defineCommands({
				global: { commands: {} },
				list: { extends: "global", commands: { search: { keys: ["Mod+K"] } } },
			}),
		).toThrow(/is bound by both "list.search" and "global.palette"/);
	});

	it("lets a text field and a page share only a key without Mod", () => {
		expect(() => catalogWith("Mod+J")).toThrow(
			'"global.leave" runs only in a text field',
		);
		expect(() => catalogWith("Escape")).toThrow(
			/is bound by both "global.(leave|blurInput)" and "global.(leave|blurInput)"/,
		);
		expect(() =>
			defineCommands({
				global: { commands: {} },
				page: { extends: "global", commands: { back: { keys: ["Escape"] } } },
			}),
		).not.toThrow();
	});

	it("rejects a global command with the name of a ui command", () => {
		expect(() =>
			defineCommands({ global: { commands: { palette: {} } } }),
		).toThrow('The global command "palette" is a command of @geonosis/ui.');
	});

	it("rejects a single key that starts a chord of the chain", () => {
		expect(() =>
			defineCommands({
				global: { commands: { goHome: { keys: [["G", "H"]] } } },
				list: { extends: "global", commands: { group: { keys: ["G"] } } },
			}),
		).toThrow(/"G" of "list.group" starts a chord in "list"/);
	});

	it("rejects two spellings of one key", () => {
		expect(() =>
			defineCommands({
				global: {
					commands: {
						open: { keys: ["Mod+O"] },
						launch: { keys: [{ mod: true, key: "O" }] },
					},
				},
			}),
		).toThrow(/is bound by both "global.open" and "global.launch"/);
	});

	it("rejects one name twice on a chain, because the ids would clash", () => {
		expect(() =>
			defineCommands({
				global: { commands: {} },
				record: { extends: "global", commands: { edit: {} } },
				list: { extends: "record", commands: { edit: {} } },
			}),
		).toThrow(/"list.edit" and "record.edit" have one name/);
	});

	it("rejects a context that extends a missing context", () => {
		const spec = {
			global: { commands: {} },
			list: { extends: "missing", commands: {} },
		};
		expect(() => defineCommands(spec as never)).toThrow(
			'Context "list" extends a missing context "missing".',
		);
	});

	it("rejects a cycle of contexts", () => {
		const spec = {
			global: { commands: {} },
			first: { extends: "second", commands: {} },
			second: { extends: "first", commands: {} },
		};
		expect(() => defineCommands(spec as never)).toThrow(
			'Context "first" extends itself through "first".',
		);
	});

	it("rejects a context that does not reach the global context", () => {
		const spec = { global: { commands: {} }, settings: { commands: {} } };
		expect(() => defineCommands(spec as never)).toThrow(
			'Context "settings" does not extend the "global" context.',
		);
	});
});

describe("commandSpec", () => {
	const catalog = defineCommands({
		global: { commands: {} },
		detail: {
			extends: "global",
			commands: {
				edit: {
					keys: ["E"],
					label: { id: "Edit", message: "Edit" },
					destructive: true,
				},
				rename: {},
				showTab: { keys: ["1", "2"], perKey: true },
			},
		},
	});
	const group = { id: "spec", label: { id: "Spec", message: "Spec" } };
	const scope = catalog.scope("spec:detail", {
		namespace: "spec",
		context: "detail",
		group,
	});

	it("takes the definition, the group of the scope, and the input", () => {
		expect(
			scopeCommand(scope, catalog.commands.detail.edit, {
				run,
				enabled: false,
			}),
		).toEqual({
			id: "spec.edit",
			label: "Edit",
			icon: undefined,
			group,
			destructive: true,
			hideFrom: undefined,
			shortcuts: ["E"],
			enabled: false,
			run,
			scope: "spec:detail",
		});
	});

	it("throws for a command without a label", () => {
		expect(() =>
			commandSpec(scope, catalog.commands.detail.rename, { run } as never),
		).toThrow(new CatalogError('Command "rename" needs a label.'));
	});

	it("gives a command per key the key at the index of its slot", () => {
		const second = commandSpec(scope, catalog.commands.detail.showTab, {
			label: "Notes",
			slot: { name: "notes", index: 1 },
			run,
		});
		expect(second.id).toBe("spec.showTab.notes");
		expect(second.shortcuts).toEqual(["2"]);
		const third = commandSpec(scope, catalog.commands.detail.showTab, {
			label: "Fees",
			slot: { name: "fees", index: 2 },
			run,
		});
		expect(third.shortcuts).toEqual([]);
		expect(commandId(scope, catalog.commands.detail.showTab, "notes")).toBe(
			"spec.showTab.notes",
		);
	});
});
