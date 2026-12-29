"use client";

import { Autocomplete } from "@base-ui/react/autocomplete";
import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import {
	createContext,
	Suspense,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { ErrorBoundary } from "react-error-boundary";
import { useStore } from "zustand";
import { hasIconSlot, LeadingIcon } from "../components/action-menu";
import { ComboboxListItem, ComboboxSearchInput } from "../components/combobox";
import { ComboboxItemText } from "../components/combobox/item-text";
import { Text } from "../components/text";
import { INTENT_PRELOAD_DELAY_MS } from "../constants";
import { useUnmountEffect } from "../hooks/use-unmount-effect";
import { CheckIcon, ChevronRightIcon, MoreIcon, SearchIcon } from "../icons";
import { rankBySearch } from "../lib/command-filter";
import { textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { QueryError } from "../patterns/query-error";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
	ComboboxCollection,
	ComboboxEmpty,
	ComboboxGroup,
	ComboboxLabel,
	ComboboxList,
} from "../ui/combobox";
import {
	Dialog,
	DialogCloseButton,
	DialogContent,
	DialogTitle,
} from "../ui/dialog";
import { Kbd } from "../ui/kbd";
import { useOverlayBelow } from "../ui/overlay-layer";
import {
	CommandRowContent,
	CommandShortcut,
	DESTRUCTIVE_ROW,
} from "./components";
import { useGroupedCommands } from "./hooks";
import {
	actionsHints,
	type KeyHint,
	PaletteHints,
	pickerHints,
	rootHints,
} from "./palette-hints";
import {
	commandSections,
	isPaletteListed,
	orderSections,
	type PaletteItem,
	type PaletteSection,
	scoreCommandSections,
	scoreRecordSection,
	TIER,
	withContext,
} from "./palette-ranking";
import {
	closePalette,
	type PalettePage,
	paletteStore,
	popPalettePage,
	pushPalettePage,
} from "./palette-store";
import type {
	PaletteActionsPage,
	PaletteRecord,
	PaletteRecords,
	PaletteRecordSearch,
	PaletteRecordsProps,
	PaletteRecordType,
} from "./palette-types";
import { commandStore } from "./store";
import type { CommandSpec, PickerPage, PickerRow } from "./types";

/**
 * The dialog of `<CommandPalette>`: the commands that run under it, the
 * record search, and the picker pages of `openPicker`. A dialog on a
 * desktop, the full screen on a phone.
 */
export function PaletteDialog({
	records = NO_RECORDS,
}: {
	records?: PaletteRecords | undefined;
}) {
	const open = useStore(paletteStore, (s) => s.open);
	const activeInputRef = useRef<HTMLInputElement>(null);
	const [givesFocusBack, setGivesFocusBack] = useState(true);

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) closePalette();
			}}
		>
			<DialogContent
				instant
				scrim="subtle"
				showCloseButton={false}
				// Without this, Base UI focuses an element that had the focus long ago.
				finalFocus={givesFocusBack}
				initialFocus={() => {
					setGivesFocusBack(document.activeElement !== document.body);
					// Base UI would wait for a frame, which loses fast typing.
					activeInputRef.current?.focus();
					return false;
				}}
				className="flex flex-col gap-0 overflow-hidden p-0 max-md:fixed max-md:inset-0 max-md:m-0 max-md:size-full max-md:max-w-none max-md:rounded-none max-md:border-0 max-md:pt-[env(safe-area-inset-top)] sm:max-w-160 md:mt-[12vh]"
			>
				<ActiveInputContext.Provider value={activeInputRef}>
					<PaletteBody records={records} />
				</ActiveInputContext.Provider>
				<DialogCloseButton className="top-4 max-md:top-[calc(env(safe-area-inset-top)+1rem)] md:hidden" />
			</DialogContent>
		</Dialog>
	);
}

/** The input of the shown frame, or `null` until the palette has opened. */
const ActiveInputContext = createContext<RefObject<HTMLInputElement | null>>({
	current: null,
});

const NO_RECORD_ROWS: PaletteRecordSearch = { status: "ready", records: [] };

function NoRecords({ children }: PaletteRecordsProps) {
	return children(NO_RECORD_ROWS);
}

/** With no record rows, no actions page opens, so nothing describes its error. */
const NO_RECORDS: PaletteRecords = {
	types: [],
	Records: NoRecords,
	describeError: (error) => {
		throw error;
	},
};

/**
 * Each frame stays mounted under the frames above it, as in Raycast. So
 * a frame shows again with its search, its highlighted row, and its
 * scroll position. Base UI has no prop that sets the highlight.
 */
function PaletteBody({ records }: { records: PaletteRecords }) {
	const frames = useStore(paletteStore, (s) => s.frames);
	const top = frames.at(-1);
	const activeInputRef = useContext(ActiveInputContext);
	useUnmountEffect(() => {
		activeInputRef.current = null;
	});
	return (
		<>
			<DialogTitle className="sr-only">
				{top ? pageTitle(top.page) : rootTitle()}
			</DialogTitle>
			{frames.map(({ id, page }) => {
				const active = id === top?.id;
				switch (page.kind) {
					case "root":
						return (
							<RootFrame
								key={id}
								active={active}
								types={records.types}
								Records={records.Records}
							/>
						);
					case "picker":
						return <PickerFrame key={id} active={active} page={page.picker} />;
					case "actions":
						return (
							<ActionsFrame
								key={id}
								active={active}
								page={page.actions}
								describeError={records.describeError}
							/>
						);
					default:
						return page satisfies never;
				}
			})}
		</>
	);
}

const rootTitle = () => t`Search`;

function pageTitle(page: PalettePage): string {
	switch (page.kind) {
		case "root":
			return rootTitle();
		case "picker":
			return page.picker.title;
		case "actions":
			return page.actions.title;
	}
}

interface FrameProps {
	active: boolean;
}

function RootFrame({
	active,
	types,
	Records,
}: FrameProps & Pick<PaletteRecords, "types" | "Records">) {
	const [search, setSearch] = useState("");
	const [type, setType] = useState<PaletteRecordType | null>(null);
	const onSearchChange = (value: string) => {
		const typed = type === null ? typedRecordType(types, value) : null;
		if (typed === null) {
			setSearch(value);
			return;
		}
		setType(typed.type);
		setSearch(typed.search);
	};
	// Backspace in the empty input removes the type before anything else.
	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (type === null || event.key !== "Backspace") return;
		if (event.currentTarget.value !== "") return;
		event.preventDefault();
		setType(null);
	};
	return (
		<Records search={search} type={type?.key ?? null}>
			{(records) => (
				<RootList
					active={active}
					search={search}
					onSearchChange={onSearchChange}
					onKeyDown={onKeyDown}
					type={type}
					records={records}
				/>
			)}
		</Records>
	);
}

function RootList({
	active,
	search,
	onSearchChange,
	onKeyDown,
	type,
	records,
}: FrameProps & {
	search: string;
	onSearchChange: (search: string) => void;
	onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	type: PaletteRecordType | null;
	records: PaletteRecordSearch;
}) {
	const { context, sections } = useRootSections(search, records, type);
	return (
		<FrameList
			active={active}
			search={search}
			onSearchChange={onSearchChange}
			onKeyDown={onKeyDown}
			title={rootTitle()}
			context={context}
			hints={rootHints()}
			leading={
				type && (
					<Badge variant="outline" className="shrink-0">
						{i18n._(type.label)}
					</Badge>
				)
			}
			placeholder={type ? t`Search records…` : t`Type a command or search…`}
			sections={sections}
			// Records that are still loading count as no rows. A type with no
			// text has nothing to search yet.
			showEmpty={
				records.status === "ready" && (type === null || search.trim() !== "")
			}
			footer={
				records.status === "searching" ? (
					<StatusRow>{t`Searching records…`}</StatusRow>
				) : records.status === "failed" ? (
					<StatusRow>{t`The record search failed. Type again to retry.`}</StatusRow>
				) : null
			}
		/>
	);
}

/**
 * The type of a trigger and a space at the start of `value`, and the text
 * after them. The trigger matches in any case.
 */
function typedRecordType(
	types: ReadonlyArray<PaletteRecordType>,
	value: string,
): { type: PaletteRecordType; search: string } | null {
	const match = /^(\S+) (.*)$/su.exec(value);
	if (!match) return null;
	const [, trigger = "", search = ""] = match;
	const type = types.find(
		(candidate) => candidate.trigger === trigger.toLowerCase(),
	);
	return type ? { type, search } : null;
}

function PickerFrame({ active, page }: FrameProps & { page: PickerPage }) {
	const [search, setSearch] = useState("");
	// With an empty search, a digit picks that row of the picker.
	const digits = search === "" && page.rows.length > 0;
	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (backOnEmptySearch(event) || event.currentTarget.value !== "") return;
		const row = digitRow(page, event);
		if (!row) return;
		event.preventDefault();
		closeThen(row.select);
	};
	const { loadError } = page;
	return (
		<FrameList
			active={active}
			search={search}
			onSearchChange={setSearch}
			title={page.title}
			placeholder={page.placeholder}
			hints={pickerHints(digits)}
			sections={pickerSections(page, search, digits)}
			showEmpty={loadError === undefined || page.rows.length > 0}
			onKeyDown={onKeyDown}
			footer={
				loadError && (
					<QueryError
						error={loadError.error}
						// The frame keeps the page from when it opened, so it
						// closes for the retry. The next open lists the loaded items.
						onRetry={() => {
							closeThen(loadError.retry);
						}}
						className="m-2 w-auto"
					/>
				)
			}
		/>
	);
}

/**
 * The actions of one record. While the actions suspend, the page shows
 * a status row. A failed load shows its error, and Retry loads again.
 */
function ActionsFrame({
	active,
	page,
	describeError,
}: FrameProps & { page: PaletteActionsPage } & Pick<
		PaletteRecords,
		"describeError"
	>) {
	const [search, setSearch] = useState("");
	const frame: ActionsFrameProps = {
		active,
		search,
		onSearchChange: setSearch,
		title: page.title,
		placeholder: t`Search actions…`,
		hints: actionsHints(),
		onKeyDown: backOnEmptySearch,
	};
	// The heading names the record while its actions load or fail, as the
	// group of its actions does once they load.
	const status = (footer: ReactNode) => (
		<FrameList
			{...frame}
			sections={[]}
			showEmpty={false}
			footer={
				<section aria-label={page.title}>
					<Text
						as="p"
						aria-hidden
						size="caption"
						tone="muted"
						weight="medium"
						className="px-4 pt-2.5"
					>
						{page.title}
					</Text>
					{footer}
				</section>
			}
		/>
	);
	return (
		<ErrorBoundary
			onReset={page.reset}
			fallbackRender={({ error, resetErrorBoundary }) =>
				status(
					<QueryError
						error={describeError(error)}
						onRetry={resetErrorBoundary}
						className="m-2 w-auto"
					/>,
				)
			}
		>
			<Suspense fallback={status(<StatusRow>{t`Loading actions…`}</StatusRow>)}>
				{page.renderActions((actions) => (
					<ActionsList frame={frame} title={page.title} actions={actions} />
				))}
			</Suspense>
		</ErrorBoundary>
	);
}

type ActionsFrameProps = Omit<FrameListProps, "sections" | "showEmpty">;

function ActionsList({
	frame,
	title,
	actions,
}: {
	frame: ActionsFrameProps;
	title: string;
	actions: ReadonlyArray<CommandSpec>;
}) {
	const sections = orderSections(
		scoreCommandSections(
			[
				{
					key: "actions",
					heading: title,
					commands: actions.filter((action) => isPaletteListed(action)),
					tier: TIER.subject,
				},
			],
			frame.search,
			// The page runs each action itself, so the key of a registered
			// command with the same id does not run it.
			{ shortcuts: false },
		),
	);
	return <FrameList {...frame} sections={sections} showEmpty />;
}

/**
 * `→` opens the page under the highlighted row: the actions of a record,
 * or the picker of a command. It acts only with the caret at the end of
 * the input, so that it still moves the caret inside the search. The
 * input value, not the search state: an IME composes in the input first.
 */
function openSubPage(
	event: KeyboardEvent<HTMLInputElement>,
	highlighted: PaletteItem | undefined,
): void {
	if (event.key !== "ArrowRight" || hasModifier(event)) return;
	const { value, selectionStart, selectionEnd } = event.currentTarget;
	if (selectionStart !== value.length || selectionEnd !== value.length) return;
	const page = subPage(highlighted);
	if (!page) return;
	event.preventDefault();
	pushPalettePage(page);
}

function subPage(
	item: PaletteItem | undefined,
): Exclude<PalettePage, { kind: "root" }> | undefined {
	switch (item?.kind) {
		case "record":
			return recordActionsPage(item.record);
		case "command":
			return item.command.picker
				? { kind: "picker", picker: item.command.picker() }
				: undefined;
		case "value":
		case undefined:
			return undefined;
	}
}

function recordActionsPage({
	label,
	actions,
}: PaletteRecord): Extract<PalettePage, { kind: "actions" }> {
	actions.reset();
	return { kind: "actions", actions: { ...actions, title: label } };
}

function hasModifier(event: KeyboardEvent): boolean {
	return event.metaKey || event.ctrlKey || event.altKey || event.shiftKey;
}

/**
 * Backspace in an empty input goes back one page. The input value, not
 * the search state: an IME composes in the input first.
 */
function backOnEmptySearch(event: KeyboardEvent<HTMLInputElement>): boolean {
	if (event.key !== "Backspace" || event.currentTarget.value !== "")
		return false;
	event.preventDefault();
	popPalettePage();
	return true;
}

function StatusRow({ children }: { children: ReactNode }) {
	return (
		<Text as="output" tone="muted" className="block px-4 py-3">
			{children}
		</Text>
	);
}

interface FrameListProps extends FrameProps {
	search: string;
	onSearchChange: (search: string) => void;
	title: string;
	placeholder: string;
	/** Shows before the text in the input. */
	leading?: ReactNode;
	/** One line under the input that names what the commands act on. */
	context?: string | undefined;
	/** The keys of the frame, in the footer. */
	hints: ReadonlyArray<KeyHint>;
	sections: PaletteSection[];
	showEmpty: boolean;
	footer?: ReactNode;
	onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

function FrameList({
	active,
	search,
	onSearchChange,
	title,
	placeholder,
	leading,
	context,
	hints,
	sections,
	showEmpty,
	footer,
	onKeyDown,
}: FrameListProps) {
	const activeInputRef = useContext(ActiveInputContext);
	const input = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const highlighted = useRef<PaletteItem | undefined>(undefined);
	const preloadIntent = useIntentPreload();
	// A hidden list loses its scroll position, so the frame keeps it.
	const scrollTop = useRef(0);
	// oxlint-disable-next-line effects/no-direct-effect -- the DOM focus and scroll position live outside React, and a frame shows without a mount.
	useLayoutEffect(() => {
		if (!active) return;
		const isOpening = activeInputRef.current === null;
		activeInputRef.current = input.current;
		// The dialog gives the first focus, after it reads which element had it.
		if (!isOpening) input.current?.focus();
		if (list.current) list.current.scrollTop = scrollTop.current;
	}, [active, activeInputRef]);
	const query = search.trim();

	return (
		<div hidden={!active} className={active ? "contents" : undefined}>
			<Autocomplete.Root
				inline
				open
				autoHighlight="always"
				keepHighlight
				items={sections}
				filter={null}
				itemToStringValue={(item: PaletteItem) => item.key}
				value={search}
				onValueChange={(value, details) => {
					// A pressed item runs its action, so its key never fills the input.
					if (details.reason !== "item-press") onSearchChange(value);
				}}
				onItemHighlighted={(item) => {
					highlighted.current = item;
					preloadIntent(
						item?.kind === "record" ? item.record.preload : undefined,
					);
				}}
			>
				<div className="contents max-md:**:data-[slot=combobox-search]:pr-10">
					<ComboboxSearchInput
						ref={input}
						plain
						aria-label={title}
						placeholder={placeholder}
						leading={leading}
						onKeyDown={(event) => {
							onKeyDown?.(event);
							if (!event.defaultPrevented)
								openSubPage(event, highlighted.current);
						}}
					/>
				</div>
				{context && (
					<Text
						as="p"
						aria-hidden
						size="caption"
						tone="muted"
						className="-mt-1.5 truncate px-4 pb-1.5"
					>
						{context}
					</Text>
				)}
				{showEmpty && (
					<ComboboxEmpty className="mx-2 flex justify-start gap-2 px-2 py-3 text-left empty:m-0 empty:p-0">
						<LeadingIcon icon={SearchIcon} />
						{query ? t`No results for “${query}”` : t`No results`}
					</ComboboxEmpty>
				)}
				<ComboboxList
					ref={list}
					onScroll={(event) => {
						scrollTop.current = event.currentTarget.scrollTop;
					}}
					aria-label={title}
					className="max-h-[min(60vh,28rem)] p-0 max-md:max-h-none max-md:flex-1"
				>
					{(section: PaletteSection) => (
						<ComboboxGroup
							key={section.key}
							items={section.items}
							className="px-2 py-1"
						>
							{section.heading && (
								<ComboboxLabel
									className={cn(
										textVariants({
											size: "caption",
											tone: "muted",
											weight: "medium",
										}),
										section.headingHidden && "sr-only",
									)}
								>
									{section.heading}
								</ComboboxLabel>
							)}
							<ComboboxCollection>
								{(item: PaletteItem) => (
									<PaletteRow key={item.key} item={item} />
								)}
							</ComboboxCollection>
						</ComboboxGroup>
					)}
				</ComboboxList>
				{footer}
				<PaletteHints hints={hints} />
			</Autocomplete.Root>
		</div>
	);
}

/**
 * Calls a preload once its row stays highlighted for the delay of a link.
 * The input keeps the focus, so no link sees the highlight. A new
 * highlight cancels the wait, as a pointer that leaves a link does.
 */
function useIntentPreload(): (preload: (() => void) | undefined) => void {
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useUnmountEffect(() => clearTimeout(timer.current));
	return (preload) => {
		clearTimeout(timer.current);
		if (preload) timer.current = setTimeout(preload, INTENT_PRELOAD_DELAY_MS);
	};
}

/** The system row height. A phone keeps the touch height of the item. */
const ROW = "min-h-row";

function PaletteRow({ item }: { item: PaletteItem }) {
	switch (item.kind) {
		case "command": {
			const { command } = item;
			return (
				<ComboboxListItem
					value={item}
					onClick={() => runFromPalette(command)}
					data-variant={command.destructive ? "destructive" : undefined}
					className={`${ROW} ${DESTRUCTIVE_ROW}`}
				>
					<CommandRowContent
						command={command}
						shortcut={
							item.shortcut && <CommandShortcut commandId={command.id} />
						}
					/>
				</ComboboxListItem>
			);
		}
		case "value":
			return <PickerValueRow item={item} />;
		case "record":
			return <RecordRow item={item} />;
	}
}

/**
 * One value of a picker. On the root page, the picker name comes before
 * the value.
 */
function PickerValueRow({
	item,
}: {
	item: Extract<PaletteItem, { kind: "value" }>;
}) {
	const { row, command, iconSlot, digit } = item;
	return (
		<ComboboxListItem
			value={item}
			onClick={() => closeThen(row.select)}
			className={ROW}
		>
			{iconSlot && <LeadingIcon icon={row.icon ?? command?.icon} />}
			{command && (
				<>
					<span className="truncate text-muted-foreground">
						{command.label.replace(/…$/u, "")}
						<span className="sr-only">: </span>
					</span>
					<ChevronRightIcon className="text-muted-foreground" />
				</>
			)}
			<span className="truncate">{row.label}</span>
			<span className="ml-auto flex items-center gap-2">
				{row.current && <CurrentMark />}
				{digit && <Kbd aria-hidden>{digit}</Kbd>}
			</span>
		</ComboboxListItem>
	);
}

/** The check on the picker row of the value in use. */
function CurrentMark() {
	return (
		<span className="flex items-center">
			<CheckIcon />
			<span className="sr-only">{t`Current`}</span>
		</span>
	);
}

function RecordRow({
	item,
}: {
	item: Extract<PaletteItem, { kind: "record" }>;
}) {
	const { icon: Icon, label, description, typeName, open } = item.record;
	return (
		<ComboboxListItem
			value={item}
			onClick={() => closeThen(open)}
			className={`${ROW} items-start`}
		>
			<Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
			<div className="flex min-w-0 flex-1 flex-col">
				<ComboboxItemText label={label} description={description} />
			</div>
			<Text as="span" size="caption" tone="muted" className="mt-0.5 shrink-0">
				{typeName}
			</Text>
			<span
				className={cn(
					textVariants({ size: "caption", tone: "muted" }),
					"hidden shrink-0 items-center gap-1.5 group-data-highlighted/item:flex no-keyboard:group-data-highlighted/item:hidden",
				)}
			>
				{t`Actions`}
				<Kbd aria-hidden>→</Kbd>
			</span>
			{/* A touch-only device has no → key, so the row holds a tap target for the actions page. */}
			<Button
				variant="ghost"
				size="icon"
				aria-label={t`Actions for ${label}`}
				onClick={(event) => {
					event.stopPropagation();
					pushPalettePage(recordActionsPage(item.record));
				}}
				className="-my-1.5 hidden shrink-0 no-keyboard:inline-flex"
			>
				<MoreIcon />
			</Button>
		</ComboboxListItem>
	);
}

/**
 * The palette is an overlay, so it lists the commands that run under the
 * overlay below it: on a list, the commands of the highlighted row. The
 * records rank as one section, in their order.
 */
function useRootSections(
	search: string,
	records: PaletteRecordSearch,
	type: PaletteRecordType | null,
): { context: string | undefined; sections: PaletteSection[] } {
	const groups = useGroupedCommands(useOverlayBelow());
	const globalScope = useStore(commandStore, (s) => s.globalScope);
	return useMemo(() => {
		// A record type keeps the palette to its records.
		const sections =
			type === null
				? scoreCommandSections(commandSections(groups, globalScope), search, {
						shortcuts: true,
					})
				: [];
		const recordSection =
			records.status === "ready"
				? scoreRecordSection(
						records.records,
						search,
						type ? i18n._(type.label) : (records.heading ?? t`Records`),
					)
				: null;
		return withContext(
			orderSections(recordSection ? [...sections, recordSection] : sections),
		);
	}, [groups, search, globalScope, records, type]);
}

function pickerSections(
	page: PickerPage,
	search: string,
	digits: boolean,
): PaletteSection[] {
	const rows = rankBySearch(page.rows, search, (row) => ({
		value: row.label,
		keywords: row.keywords,
	}));
	const iconSlot = hasIconSlot(page.rows);
	return [
		{
			key: "picker",
			items: rows.map(({ item: row }, index) => ({
				kind: "value",
				key: row.key,
				row,
				iconSlot,
				digit: digits ? digitOf(index) : undefined,
			})),
		},
	];
}

/**
 * A picker command opens its page on top of this one, so `Backspace`
 * shows this page again. The other commands close the palette first.
 */
function runFromPalette(command: CommandSpec): void {
	if (command.picker)
		pushPalettePage({ kind: "picker", picker: command.picker() });
	else closeThen(command.run);
}

/**
 * Closes the palette first, so a command that opens an overlay or a
 * picker page opens it on its own.
 */
function closeThen(action: () => void | Promise<void>): void {
	closePalette();
	void action();
}

const DIGIT_ROWS = 9;

function digitOf(index: number): string | undefined {
	return index < DIGIT_ROWS ? String(index + 1) : undefined;
}

function digitRow(
	page: PickerPage,
	event: KeyboardEvent,
): PickerRow | undefined {
	if (event.metaKey || event.ctrlKey || event.altKey) return undefined;
	if (!/^[1-9]$/u.test(event.key)) return undefined;
	return page.rows[Number(event.key) - 1];
}
