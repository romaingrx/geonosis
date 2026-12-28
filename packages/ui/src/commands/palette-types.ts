import type { MessageDescriptor } from "@lingui/core";
import type { ComponentType, ReactNode } from "react";
import type { IconLike } from "../icons/types";
import type { QueryErrorDisplay } from "../patterns/query-error";
import type { CommandSpec } from "./types";

/** One record of the palette search. */
export interface PaletteRecord {
	key: string;
	icon: IconLike;
	label: string;
	description: string | null;
	/** The record type, for example "Contact". */
	typeName: string;
	/** The palette closes before it calls `open`. */
	open: () => void;
	/**
	 * Loads the data of `open` ahead. The palette calls it when the row
	 * stays highlighted for `INTENT_PRELOAD_DELAY_MS`, as a link preloads
	 * on hover.
	 */
	preload: () => void;
	/** `→` on the row of the record opens a page of these actions. */
	actions: PaletteRecordActions;
}

/**
 * The actions of a record. The page lists the enabled specs and runs them
 * itself, not through the registry.
 */
interface PaletteRecordActions {
	/**
	 * Renders `list` with the actions of the record while the page is open.
	 * The element suspends while the record loads, and throws when the load
	 * fails.
	 */
	renderActions: (
		list: (actions: ReadonlyArray<CommandSpec>) => ReactNode,
	) => ReactNode;
	/**
	 * Clears a failed load, so that the next render loads again. The
	 * palette calls it when it opens the page and on Retry.
	 */
	reset: () => void;
}

/** The actions page of a record. */
export interface PaletteActionsPage extends PaletteRecordActions {
	/** The name of the record. */
	title: string;
}

/**
 * `searching` gives no rows: rows of an older search would let Enter open
 * a record that the search no longer matches. `failed` gives no rows, and
 * the commands stay usable.
 */
export type PaletteRecordSearch =
	| { status: "searching" }
	| { status: "failed" }
	| {
			status: "ready";
			records: ReadonlyArray<PaletteRecord>;
			/** The heading of the records, for example "Recent". Without it, "Records". */
			heading?: string;
	  };

/**
 * A record type that the search can keep to. The user types `trigger`
 * and a space at the start of the input, as in the Linear command menu.
 */
export interface PaletteRecordType {
	key: string;
	/** Typed before a space, for example `"v"`. Write it in lower case. */
	trigger: string;
	/** The name of the type on the chip in the input, for example "Projects". */
	label: MessageDescriptor;
}

export interface PaletteRecordsProps {
	search: string;
	/** The `key` of the record type that the search keeps to, or `null` for every type. */
	type: string | null;
	children: (records: PaletteRecordSearch) => ReactNode;
}

/** The records of the palette. The app gives them, because this package does not know the records. */
export interface PaletteRecords {
	/** The record types that a typed trigger keeps the search to. */
	types: ReadonlyArray<PaletteRecordType>;
	/**
	 * Renders `children` with the records of `search`, which show under the
	 * commands in the order that it gives.
	 */
	Records: ComponentType<PaletteRecordsProps>;
	/** Translates the error of a failed actions load into the copy of the actions page. */
	describeError: (error: unknown) => QueryErrorDisplay;
}
