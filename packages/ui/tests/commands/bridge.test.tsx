import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogTitle,
} from "@geonosis/ui/alert-dialog";
import { CommandsProvider } from "@geonosis/ui/commands/components";
import {
	useActivateScope,
	useRegisterCommand,
} from "@geonosis/ui/commands/hooks";
import {
	activateGlobalScope,
	activateScope,
} from "@geonosis/ui/commands/store";
import {
	resetScopeCatalogForTests,
	declareScope,
} from "@geonosis/ui/commands/types";
import { Dialog, DialogContent, DialogTitle } from "@geonosis/ui/dialog";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@geonosis/ui/select";
import { testCommandId } from "@geonosis/ui/testing";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

// B extends A, so both can be active in one layer.
const SCOPE_A = declareScope("test:bridge-a", ["a"]);
const SCOPE_B = declareScope("test:bridge-b", ["b", "a"]);

beforeEach(() => {
	resetScopeCatalogForTests();
	declareScope("test:bridge-a", ["a"]);
	declareScope("test:bridge-b", ["b", "a"]);
});

function Harness({ children }: { children: React.ReactNode }) {
	return <CommandsProvider>{children}</CommandsProvider>;
}

describe("useCommandHotkey — chord sequences", () => {
	it("fires the callback when the full chord is pressed in order", async () => {
		const run = vi.fn();
		const id = testCommandId("test.chord-go-runs");
		function Probe() {
			useRegisterCommand({
				id,
				label: "Go to runs",
				scope: SCOPE_A,
				shortcuts: [["G", "L"]],
				run,
			});
			return null;
		}

		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});

		const user = userEvent.setup();
		await user.keyboard("g");
		await user.keyboard("l");

		expect(run).toHaveBeenCalledTimes(1);
	});

	it("does not fire on the chord's last key alone", async () => {
		const run = vi.fn();
		const id = testCommandId("test.chord-no-bare-l");
		function Probe() {
			useRegisterCommand({
				id,
				label: "Go to runs",
				scope: SCOPE_A,
				shortcuts: [["G", "L"]],
				run,
			});
			return null;
		}

		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});

		const user = userEvent.setup();
		await user.keyboard("l");

		expect(run).not.toHaveBeenCalled();
	});

	it("times out: G then a long pause then L does not complete", async () => {
		const run = vi.fn();
		const id = testCommandId("test.chord-timeout");
		function Probe() {
			useRegisterCommand({
				id,
				label: "Timeout chord",
				scope: SCOPE_A,
				shortcuts: [["G", "L"]],
				run,
			});
			return null;
		}

		vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
		onTestFinished(() => {
			vi.useRealTimers();
		});
		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});

		const user = userEvent.setup();
		await user.keyboard("g");
		// A chord reads Date.now(). The default sequence timeout is 1000 ms.
		vi.advanceTimersByTime(1001);
		await user.keyboard("l");

		expect(run).not.toHaveBeenCalled();
	});

	it("coexists with a single-key handler for a different key", async () => {
		const chordRun = vi.fn();
		const singleRun = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.chord-coexist"),
				label: "Chord",
				scope: SCOPE_A,
				shortcuts: [["G", "L"]],
				run: chordRun,
			});
			useRegisterCommand({
				id: testCommandId("test.single-coexist"),
				label: "Single",
				scope: SCOPE_B,
				shortcuts: ["K"],
				run: singleRun,
			});
			return null;
		}

		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
			activateScope(SCOPE_B);
		});

		const user = userEvent.setup();
		await user.keyboard("k");
		expect(singleRun).toHaveBeenCalledTimes(1);
		expect(chordRun).not.toHaveBeenCalled();

		await user.keyboard("g");
		await user.keyboard("l");
		expect(chordRun).toHaveBeenCalledTimes(1);
		// Single-key handler stays at 1 — no extra fire from the chord
		// completing on a different key.
		expect(singleRun).toHaveBeenCalledTimes(1);
	});

	it("a chord step does not fire the single key it shares", async () => {
		const chordRun = vi.fn();
		const singleRun = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.chord-shared-key"),
				label: "Chord",
				scope: SCOPE_A,
				shortcuts: [["G", "C"]],
				run: chordRun,
			});
			useRegisterCommand({
				id: testCommandId("test.single-shared-key"),
				label: "Single",
				scope: SCOPE_B,
				shortcuts: ["C"],
				run: singleRun,
			});
			return null;
		}

		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
			activateScope(SCOPE_B);
		});

		const user = userEvent.setup();
		await user.keyboard("g");
		await user.keyboard("c");
		expect(chordRun).toHaveBeenCalledTimes(1);
		expect(singleRun).not.toHaveBeenCalled();
	});

	it("the second key of a disabled chord does not fire a single key", async () => {
		const singleRun = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.chord-enabled"),
				label: "Enabled chord",
				scope: SCOPE_A,
				shortcuts: [["G", "C"]],
				run: vi.fn(),
			});
			useRegisterCommand({
				id: testCommandId("test.chord-disabled"),
				label: "Disabled chord",
				scope: SCOPE_A,
				shortcuts: [["G", "O"]],
				enabled: false,
				run: vi.fn(),
			});
			useRegisterCommand({
				id: testCommandId("test.single-disabled-chord-key"),
				label: "Single",
				scope: SCOPE_B,
				shortcuts: ["O"],
				run: singleRun,
			});
			return null;
		}

		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
			activateScope(SCOPE_B);
		});

		const user = userEvent.setup();
		await user.keyboard("g");
		await user.keyboard("o");
		expect(singleRun).not.toHaveBeenCalled();
	});

	it("does not fire when the chord's scope is inactive", async () => {
		const run = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.chord-inactive-scope"),
				label: "Inactive chord",
				scope: SCOPE_A,
				shortcuts: [["G", "L"]],
				run,
			});
			return null;
		}

		render(<Probe />, { wrapper: Harness });
		// Scope is registered but never activated.

		const user = userEvent.setup();
		await user.keyboard("g");
		await user.keyboard("l");

		expect(run).not.toHaveBeenCalled();
	});
});

describe("useCommandHotkey — several keys", () => {
	it("runs once while a key with Mod is held", () => {
		const run = vi.fn();
		const id = testCommandId("test.held-mod-key");
		function Probe() {
			useRegisterCommand({
				id,
				label: "Toggle",
				scope: SCOPE_A,
				shortcuts: ["Control+J"],
				run,
			});
			useActivateScope({ id: SCOPE_A });
			return null;
		}
		render(
			<Harness>
				<Probe />
			</Harness>,
		);

		for (const repeat of [false, true, true])
			fireEvent.keyDown(document.body, { key: "j", ctrlKey: true, repeat });

		expect(run).toHaveBeenCalledTimes(1);
	});

	it("fires on each key of the list", async () => {
		const run = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.several-keys"),
				label: "Next row",
				scope: SCOPE_A,
				shortcuts: ["J", "ArrowDown", ["G", "N"]],
				run,
			});
			return null;
		}
		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});

		const user = userEvent.setup();
		await user.keyboard("j");
		await user.keyboard("{ArrowDown}");
		await user.keyboard("g");
		await user.keyboard("n");
		expect(run).toHaveBeenCalledTimes(3);
	});
});

describe("useCommandHotkey — text fields", () => {
	it.each([
		{ shortcut: "Mod+Backspace", key: "{Backspace}", fires: 0 },
		{ shortcut: "Mod+K", key: "k", fires: 1 },
	] as const)(
		"$shortcut fires $fires time(s) from a text field",
		async ({ shortcut, key, fires }) => {
			const run = vi.fn();
			function Probe() {
				useRegisterCommand({
					id: testCommandId("test.from-text-field"),
					label: "From a text field",
					scope: SCOPE_A,
					shortcuts: [shortcut],
					run,
				});
				return <input aria-label="Text" />;
			}
			const { getByRole } = render(<Probe />, { wrapper: Harness });
			act(() => {
				activateScope(SCOPE_A);
			});

			const user = userEvent.setup();
			await user.click(getByRole("textbox", { name: "Text" }));
			// TSH reads `Mod` as Meta or Control, from the platform. One of
			// the two presses matches.
			await user.keyboard(`{Meta>}${key}{/Meta}{Control>}${key}{/Control}`);

			expect(run).toHaveBeenCalledTimes(fires);
		},
	);
});

describe("useCommandHotkey — Space", () => {
	it.each([
		{ focus: "a link", Focused: () => <a href="/row">Row</a>, fires: 1 },
		{
			focus: "a button",
			Focused: () => <button type="button">Row</button>,
			fires: 0,
		},
	])("fires $fires time(s) from $focus", async ({ Focused, fires }) => {
		const run = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.space"),
				label: "Peek",
				scope: SCOPE_A,
				shortcuts: ["Space"],
				run,
			});
			return <Focused />;
		}
		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});
		screen.getByText("Row").focus();

		await userEvent.setup().keyboard(" ");
		expect(run).toHaveBeenCalledTimes(fires);
	});
});

describe("useCommandHotkey — Enter", () => {
	it.each([
		{ focus: "the page", Focused: () => <p tabIndex={-1}>Row</p>, fires: 1 },
		{ focus: "a link", Focused: () => <a href="/row">Row</a>, fires: 0 },
		{
			focus: "a button",
			Focused: () => <button type="button">Row</button>,
			fires: 0,
		},
	])("fires $fires time(s) from $focus", async ({ Focused, fires }) => {
		const run = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.enter"),
				label: "Open full page",
				scope: SCOPE_A,
				shortcuts: ["Enter"],
				run,
			});
			return <Focused />;
		}
		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});
		screen.getByText("Row").focus();

		await userEvent.setup().keyboard("{Enter}");
		expect(run).toHaveBeenCalledTimes(fires);
	});
});

describe("useCommandHotkey — a key that something else used", () => {
	it("runs the command of Escape", async () => {
		const run = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.leave"),
				label: "Leave the field",
				scope: SCOPE_A,
				shortcuts: ["Escape"],
				onlyInTextField: true,
				run,
			});
			return (
				<input
					aria-label="Text"
					onKeyDown={(event) => event.preventDefault()}
				/>
			);
		}
		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});
		screen.getByRole("textbox", { name: "Text" }).focus();

		await userEvent.setup().keyboard("{Escape}");

		expect(run).toHaveBeenCalledOnce();
	});

	it("splits Escape between a text field and the page", async () => {
		const leave = vi.fn();
		const back = vi.fn();
		const warn = vi.spyOn(console, "warn");
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.leave"),
				label: "Leave the field",
				scope: SCOPE_A,
				shortcuts: ["Escape"],
				onlyInTextField: true,
				run: leave,
			});
			useRegisterCommand({
				id: testCommandId("test.back"),
				label: "Back",
				scope: SCOPE_A,
				shortcuts: ["Escape"],
				run: back,
			});
			return <input aria-label="Text" />;
		}
		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});
		const user = userEvent.setup();
		await user.keyboard("{Escape}");
		expect(leave).not.toHaveBeenCalled();
		expect(back).toHaveBeenCalledOnce();

		await user.click(screen.getByRole("textbox", { name: "Text" }));
		await user.keyboard("{Escape}");
		expect(leave).toHaveBeenCalledOnce();
		expect(back).toHaveBeenCalledOnce();
		expect(warn).not.toHaveBeenCalled();
	});

	it("does not run the command", async () => {
		const run = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.bold"),
				label: "Toggle sidebar",
				scope: SCOPE_A,
				shortcuts: ["Control+B"],
				run,
			});
			return (
				<input
					aria-label="Text"
					onKeyDown={(event) => event.preventDefault()}
				/>
			);
		}
		render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE_A);
		});
		const user = userEvent.setup();

		await user.keyboard("{Control>}b{/Control}");
		expect(run).toHaveBeenCalledOnce();
		screen.getByRole("textbox", { name: "Text" }).focus();
		await user.keyboard("{Control>}b{/Control}");

		expect(run).toHaveBeenCalledOnce();
	});
});

describe("useCommandHotkey — arrow keys", () => {
	it.each([
		{ focus: "the page", Focused: () => <p tabIndex={-1}>Row</p>, fires: 1 },
		{
			focus: "a list box",
			Focused: () => (
				// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the popup of a Base UI select or combobox is a listbox, not a native select.
				<div role="listbox" aria-label="Options" tabIndex={-1}>
					Row
				</div>
			),
			fires: 0,
		},
		{
			focus: "a tab",
			Focused: () => (
				<div role="tablist">
					<button type="button" role="tab" aria-selected>
						Row
					</button>
				</div>
			),
			fires: 1,
		},
	])(
		"ArrowDown fires $fires time(s) from $focus",
		async ({ Focused, fires }) => {
			const run = vi.fn();
			function Probe() {
				useRegisterCommand({
					id: testCommandId("test.arrow-down"),
					label: "Next row",
					scope: SCOPE_A,
					shortcuts: ["ArrowDown"],
					run,
				});
				return <Focused />;
			}
			render(<Probe />, { wrapper: Harness });
			act(() => {
				activateScope(SCOPE_A);
			});
			screen.getByText("Row").focus();

			await userEvent.setup().keyboard("{ArrowDown}");
			expect(run).toHaveBeenCalledTimes(fires);
		},
	);
});

describe("useCommandHotkey — side arrow keys", () => {
	it.each([
		{
			focus: "the trigger of a popup",
			Focused: () => (
				<button type="button" aria-haspopup="menu">
					Row
				</button>
			),
			fires: 1,
		},
		{
			focus: "a tab",
			Focused: () => (
				<div role="tablist">
					<button type="button" role="tab" aria-selected>
						Row
					</button>
				</div>
			),
			fires: 0,
		},
	])(
		"Shift+ArrowRight fires $fires time(s) from $focus",
		async ({ Focused, fires }) => {
			const run = vi.fn();
			function Probe() {
				useRegisterCommand({
					id: testCommandId("test.next-page"),
					label: "Next page",
					scope: SCOPE_A,
					shortcuts: ["Shift+ArrowRight"],
					run,
				});
				return <Focused />;
			}
			render(<Probe />, { wrapper: Harness });
			act(() => {
				activateScope(SCOPE_A);
			});
			screen.getByText("Row").focus();

			await userEvent.setup().keyboard("{Shift>}{ArrowRight}{/Shift}");
			expect(run).toHaveBeenCalledTimes(fires);
		},
	);
});

function ActivateScope() {
	useActivateScope({ id: SCOPE_A });
	return null;
}

describe("useCommandHotkey — overlays", () => {
	it.each([
		{ scope: "a scope activated under the dialog", where: "under", fires: 0 },
		{ scope: "a scope activated in the dialog", where: "in", fires: 1 },
		{ scope: "the global scope", where: "global", fires: 1 },
	])(
		"$scope fires $fires time(s) while the dialog is open",
		async ({ where, fires }) => {
			const run = vi.fn();
			function Probe() {
				useRegisterCommand({
					id: testCommandId("test.single-with-dialog"),
					label: "Single",
					scope: SCOPE_A,
					shortcuts: ["E"],
					run,
				});
				useEffect(() => {
					return where === "global" ? activateGlobalScope(SCOPE_A) : undefined;
				}, []);
				return (
					<>
						{where === "under" && <ActivateScope />}
						<Dialog open>
							<DialogContent>
								<DialogTitle>Dialog</DialogTitle>
								{where === "in" && <ActivateScope />}
							</DialogContent>
						</Dialog>
					</>
				);
			}

			render(<Probe />, { wrapper: Harness });

			const user = userEvent.setup();
			await user.keyboard("e");
			expect(run).toHaveBeenCalledTimes(fires);
		},
	);

	it("stops the global scope while an alert dialog is open", async () => {
		const run = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.global-with-alert"),
				label: "Go",
				scope: SCOPE_A,
				shortcuts: [["G", "C"]],
				run,
			});
			useEffect(() => activateGlobalScope(SCOPE_A), []);
			return (
				<AlertDialog open>
					<AlertDialogContent>
						<AlertDialogTitle>Delete?</AlertDialogTitle>
					</AlertDialogContent>
				</AlertDialog>
			);
		}
		render(<Probe />, { wrapper: Harness });

		const user = userEvent.setup();
		await user.keyboard("g");
		await user.keyboard("c");
		expect(run).not.toHaveBeenCalled();
	});

	it("stops the commands under a select only while it is open", async () => {
		const run = vi.fn();
		function Probe() {
			useRegisterCommand({
				id: testCommandId("test.single-with-select"),
				label: "Single",
				scope: SCOPE_A,
				shortcuts: ["E"],
				run,
			});
			return (
				<>
					<ActivateScope />
					<Select>
						<SelectTrigger aria-label="Pick">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="a">A</SelectItem>
						</SelectContent>
					</Select>
				</>
			);
		}
		render(<Probe />, { wrapper: Harness });
		const user = userEvent.setup();

		await user.keyboard("e");
		expect(run).toHaveBeenCalledTimes(1);

		await user.click(screen.getByRole("combobox", { name: "Pick" }));
		await screen.findByRole("listbox");
		await user.keyboard("e");
		expect(run).toHaveBeenCalledTimes(1);

		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
		await user.keyboard("e");
		expect(run).toHaveBeenCalledTimes(2);
	});
});
