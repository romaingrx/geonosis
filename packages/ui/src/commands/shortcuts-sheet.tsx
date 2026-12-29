"use client";

import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import { Fragment, useMemo, useState } from "react";
import { AppSheet } from "../components/app-sheet/app-sheet";
import { SearchInput } from "../components/search-input";
import { Text } from "../components/text";
import { containsEveryWord, searchWords } from "../lib/command-filter";
import { textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { Section } from "../patterns/section";
import { KbdSequence } from "../ui/kbd";
import { useOverlayBelow } from "../ui/overlay-layer";
import { type Scope, scopeCommand } from "./catalog";
import { commandToChipsList } from "./chips";
import { chromeCommandId, GEONOSIS_COMMANDS } from "./chrome-commands";
import { useGroupedCommands, useRegisterCommand } from "./hooks";
import { type CommandId, type GlobalContext, isListedIn } from "./types";

/** Command id owned by `<ShortcutsSheet>` — exported so consumer-side
 * chrome (e.g. a sidebar footer item) can bind to the same command. */
export const SHORTCUTS_SHEET_COMMAND_ID: CommandId =
	chromeCommandId("shortcutsSheet");

export interface ShortcutsSheetProps {
	/** The global scope, where the toggle command registers. */
	scope: Scope<GlobalContext>;
}

/**
 * Global keyboard cheatsheet. Reads every command that runs here from
 * the registry and renders a searchable grouped list. Opens on `?`.
 */
export function ShortcutsSheet({ scope }: ShortcutsSheetProps) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");

	useRegisterCommand(
		scopeCommand(scope, GEONOSIS_COMMANDS.shortcutsSheet, {
			run: () =>
				setOpen((s) => {
					if (s) setQuery("");
					return !s;
				}),
		}),
	);

	return (
		<AppSheet
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) setQuery("");
			}}
			heading={{
				title: t`Keyboard shortcuts`,
			}}
			toolbar={
				<SearchInput
					value={query}
					onValueChange={setQuery}
					placeholder={t`Search shortcuts`}
					// Client-side filter — no server call to hammer, so
					// dispatch on every keystroke for instant feedback.
					debounceMs={0}
				/>
			}
		>
			<ShortcutsList query={query} />
		</AppSheet>
	);
}

/**
 * The sheet is an overlay too, so it lists the commands that run under
 * the overlay below it.
 */
function ShortcutsList({ query }: { query: string }) {
	const grouped = useGroupedCommands(useOverlayBelow());
	const filtered = useMemo(() => {
		// Cheatsheet is for *actionable* shortcuts. Drop entries that
		// either have no key bound (e.g. menu-only actions like "Delete
		// run") or are currently gated off — advertising a key that
		// does nothing on press is misleading. Mirrors the default
		// `showIfDisabled: false` on `<CommandShortcut>`.
		const words = searchWords(query);
		return grouped
			.map((group) => ({
				...group,
				commands: group.commands.filter((c) => {
					if (!isListedIn(c, "shortcuts")) return false;
					if (commandToChipsList(c).length === 0) return false;
					if (c.enabled === false) return false;
					return containsEveryWord({ value: c.label }, words);
				}),
			}))
			.filter((group) => group.commands.length > 0);
	}, [grouped, query]);

	return (
		<div className="px-4 py-3">
			{filtered.map((group) => (
				<Section
					key={group.group.id}
					size="label"
					tone="muted"
					title={i18n._(group.group.label)}
					className="mb-5 last:mb-0"
				>
					<ul className="space-y-0.5">
						{group.commands.map((command) => (
							<li
								className={cn(
									textVariants(),
									"flex items-center justify-between gap-4 rounded-md px-2 py-1.5 hover:bg-muted/50",
								)}
								key={command.id}
							>
								<span className="truncate">{command.label}</span>
								<span className="inline-flex items-center gap-1">
									{commandToChipsList(command).map((chips, i) => (
										// oxlint-disable-next-line react/no-array-index-key -- two shortcuts can format to equal chips
										<Fragment key={i}>
											{i > 0 ? (
												<Text
													as="span"
													size="caption"
													tone="muted"
													className="no-keyboard:hidden"
												>
													{t({
														message: "or",
														context: "keyboard shortcut alternatives",
													})}
												</Text>
											) : null}
											<KbdSequence chips={chips} />
										</Fragment>
									))}
								</span>
							</li>
						))}
					</ul>
				</Section>
			))}
			{filtered.length === 0 ? (
				<Text as="p" tone="muted" className="py-10 text-center">
					{query
						? t`No shortcuts match “${query}”.`
						: t`No shortcuts available in the current context.`}
				</Text>
			) : null}
		</div>
	);
}
