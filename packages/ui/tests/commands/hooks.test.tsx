import {
	type CommandNamespace,
	commandSpec,
	defineCommands,
} from "@geonosis/ui/commands/catalog";
import { CommandsProvider } from "@geonosis/ui/commands/components";
import { CommandMetadataDriftError } from "@geonosis/ui/commands/errors";
import {
	useGroupedCommands,
	useRegisterCommand,
	useRegisterCommands,
} from "@geonosis/ui/commands/hooks";
import {
	activateScope,
	commandStore,
	registerCommands,
	runCommand,
} from "@geonosis/ui/commands/store";
import {
	resetScopeCatalogForTests,
	type Command,
	type CommandSpec,
	declareScope,
} from "@geonosis/ui/commands/types";
import { CheckIcon, CloseIcon } from "@geonosis/ui/icons";
import {
	OverlayLayerProvider,
	OverlayOpenProvider,
} from "@geonosis/ui/overlay-layer";
import { testCommandId } from "@geonosis/ui/testing";
import { act, render, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const SCOPE = declareScope("test:scope", ["test"]);

const CATALOG = defineCommands({
	global: { commands: {} },
	list: { extends: "global", commands: { one: {}, two: {} } },
});

beforeEach(() => {
	resetScopeCatalogForTests();
	declareScope("test:scope", ["test"]);
});

function Harness({ children }: { children: React.ReactNode }) {
	return <CommandsProvider>{children}</CommandsProvider>;
}

describe("useRegisterCommand — fresh closure", () => {
	it("imperative dispatch uses the latest `run` after re-render", async () => {
		const first = vi.fn();
		const second = vi.fn();
		let run = first;
		const id = testCommandId("test.fresh");
		function Probe() {
			useRegisterCommand({
				id,
				label: "Fresh",
				scope: SCOPE,
				run,
			});
			return null;
		}

		const { rerender } = render(<Probe />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE);
		});

		run = second;
		rerender(<Probe />);

		await runCommand(id);
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledTimes(1);
	});
});

function LivenessProbe({ onRender }: { onRender: () => void }) {
	onRender();
	useRegisterCommand({
		id: testCommandId("test.liveness"),
		label: "Liveness",
		scope: SCOPE,
		shortcuts: ["E"],
		run: () => undefined,
	});
	return null;
}

function Overlays({ count }: { count: number }) {
	if (count === 0) return null;
	return (
		<OverlayOpenProvider open closeOnBack={null}>
			<OverlayLayerProvider kind="popover">
				{count === 2 ? (
					<OverlayLayerProvider kind="menu">{null}</OverlayLayerProvider>
				) : null}
			</OverlayLayerProvider>
		</OverlayOpenProvider>
	);
}

describe("useRegisterCommand — overlays", () => {
	it("does not re-render when the command's liveness changes", () => {
		let renders = 0;
		const countRender = () => {
			renders += 1;
		};
		render(<LivenessProbe onRender={countRender} />, { wrapper: Harness });
		act(() => {
			activateScope(SCOPE);
		});
		const overlays = render(<Overlays count={0} />);

		const beforeOverlays = renders;
		overlays.rerender(<Overlays count={1} />);
		expect(renders).toBe(beforeOverlays);

		overlays.rerender(<Overlays count={2} />);
		expect(renders).toBe(beforeOverlays);

		overlays.unmount();
	});
});

describe("useRegisterCommand — drift guard (dev)", () => {
	it("throws when a stable field changes after first render", () => {
		const id = testCommandId("test.drift");
		const base: Command = {
			id,
			label: "Original",
			scope: SCOPE,
			run: () => {},
		};
		const { rerender } = renderHook(
			({ command }: { command: Command }) => useRegisterCommand(command),
			{ initialProps: { command: base } },
		);
		expect(() => rerender({ command: { ...base, destructive: true } })).toThrow(
			CommandMetadataDriftError,
		);
	});

	it("keeps the registered label and icon current when a toggle flips", () => {
		const id = testCommandId("test.toggle");
		const base: Command = {
			id,
			label: "Activate",
			icon: CheckIcon,
			scope: SCOPE,
			run: () => {},
		};
		const { rerender } = renderHook(
			({ command }: { command: Command }) => useRegisterCommand(command),
			{ initialProps: { command: base } },
		);
		rerender({
			command: { ...base, label: "Deactivate", icon: CloseIcon },
		});
		const registered = commandStore.getState().commands.get(id);
		expect(registered?.label).toBe("Deactivate");
		expect(registered?.icon).toBe(CloseIcon);
	});

	it("does not throw when only `enabled` changes", () => {
		const id = testCommandId("test.enabled-flip");
		const base: Command = {
			id,
			label: "Gated",
			scope: SCOPE,
			run: () => {},
			enabled: true,
		};
		const { rerender } = renderHook(
			({ command }: { command: Command }) => useRegisterCommand(command),
			{ initialProps: { command: base } },
		);
		expect(() =>
			rerender({ command: { ...base, enabled: false } }),
		).not.toThrow();
	});
});

function listScope() {
	return CATALOG.scope("test:list", { namespace: "test", context: "list" });
}

function buildSpecs(
	namespace: CommandNamespace<"list">,
): CommandSpec<"list">[] {
	const { one, two } = CATALOG.commands.list;
	return [
		commandSpec(namespace, one, { label: "One", run: () => {} }),
		commandSpec(namespace, two, { label: "Two", run: () => {} }),
	];
}

describe("useRegisterCommands", () => {
	it("registers every spec under the given scope", () => {
		const scope = listScope();
		const specs = buildSpecs(scope);
		renderHook(() => useRegisterCommands(scope, specs));
		const { commands } = commandStore.getState();
		for (const spec of specs) {
			expect(commands.get(spec.id)?.scope).toBe(scope.id);
		}
	});

	it("throws when a spec is not in the namespace of the scope", () => {
		const scope = listScope();
		const specs = buildSpecs(
			CATALOG.namespace("other", { contexts: ["list"] }),
		);
		expect(() => renderHook(() => useRegisterCommands(scope, specs))).toThrow(
			/not in the namespace "test"/,
		);
	});

	it("throws in dev when the specs length changes between renders", () => {
		const scope = listScope();
		const specs = buildSpecs(scope);
		const { rerender } = renderHook(
			({ list }: { list: CommandSpec<"list">[] }) =>
				useRegisterCommands(scope, list),
			{ initialProps: { list: specs } },
		);
		expect(() => rerender({ list: specs.slice(0, 1) })).toThrow(
			/number of registered commands changed/,
		);
	});
});

describe("useGroupedCommands", () => {
	it("throws when two groups share an id", () => {
		const label = { id: "clips", message: "Clips" };
		for (const [id, group] of [
			["test.first", { id: "clips", label }],
			["test.second", { id: "clips", label }],
		] as const) {
			registerCommands([
				{
					id: testCommandId(id),
					label: id,
					scope: SCOPE,
					group,
					run: () => {},
				},
			]);
		}
		activateScope(SCOPE);

		expect(() => renderHook(() => useGroupedCommands(undefined))).toThrow(
			/the id "clips", which another group already uses/,
		);
	});
});
