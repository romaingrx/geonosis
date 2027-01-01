import type { LinkProps } from "@tanstack/react-router";

type Path = NonNullable<LinkProps["to"]>;

/** The pages in the sidebar, in their order. */
export const APP_PAGES = [
	"/waiting",
	"/issues",
	"/map",
	"/goals/new",
] as const satisfies ReadonlyArray<Path>;

export const SETTINGS = "/settings" satisfies Path;

/** The pages in the sidebar of the settings. */
export const SETTINGS_PAGES = [
	"/settings/preferences",
] as const satisfies ReadonlyArray<Path>;
