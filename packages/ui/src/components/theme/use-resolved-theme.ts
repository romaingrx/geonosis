import { useSyncExternalStore } from "react";
import type { ResolvedTheme, Theme } from "./theme";

const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

function subscribeToMediaQuery(onStoreChange: () => void) {
	const mql = window.matchMedia(DARK_MEDIA_QUERY);
	mql.addEventListener("change", onStoreChange);
	return () => mql.removeEventListener("change", onStoreChange);
}

function getSystemSnapshot(): ResolvedTheme {
	return window.matchMedia(DARK_MEDIA_QUERY).matches ? "dark" : "light";
}

export function useResolvedTheme(theme: Theme): ResolvedTheme {
	const systemTheme = useSyncExternalStore(
		subscribeToMediaQuery,
		getSystemSnapshot,
	);
	return theme === "system" ? systemTheme : theme;
}
