import type { ShortcutChips } from "../lib/shortcut-format";
import { SpecMenuItem } from "./components";
import type { CommandId, CommandSpec } from "./types";

export interface SpecMenuItemsProps {
	specs: readonly CommandSpec[];
	/** Omit it when no spec shows a shortcut chip. */
	shortcuts?: Record<CommandId, ShortcutChips | null>;
}

/** The items of one menu section, in order. A disabled spec stays out. */
export function SpecMenuItems({ specs, shortcuts }: SpecMenuItemsProps) {
	return specs.map((spec) => (
		<SpecMenuItem
			key={spec.id}
			spec={spec}
			shortcut={shortcuts?.[spec.id] ?? null}
			showIfDisabled={false}
		/>
	));
}
