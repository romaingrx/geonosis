import {
	createContext,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import type { Theme } from "./theme";
import { useResolvedTheme } from "./use-resolved-theme";

interface ThemeContextValue {
	theme: Theme;
	setTheme: (theme: Theme) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

interface ThemeProviderProps {
	children: ReactNode;
	/** Controlled theme. Pair with {@link onThemeChange}. */
	theme?: Theme;
	/** Initial theme when {@link theme} is unset. */
	defaultTheme?: Theme;
	onThemeChange?: (theme: Theme) => void;
}

/**
 * Owns theme context + applies the resolved ``light``/``dark`` class
 * on ``documentElement``. Controlled via ``theme`` / ``onThemeChange``
 * when the app persists the preference; otherwise falls back to the
 * uncontrolled ``defaultTheme`` useState. The library is free of
 * persistence policy — pass the controlled props from the app-level
 * store.
 */
export function ThemeProvider({
	children,
	theme: themeProp,
	defaultTheme = "system",
	onThemeChange,
}: ThemeProviderProps) {
	const [themeUncontrolled, setThemeUncontrolled] =
		useState<Theme>(defaultTheme);
	const theme = themeProp ?? themeUncontrolled;
	const setTheme = useCallback(
		(next: Theme) => {
			if (themeProp === undefined) setThemeUncontrolled(next);
			onThemeChange?.(next);
		},
		[themeProp, onThemeChange],
	);

	const resolved = useResolvedTheme(theme);
	// oxlint-disable-next-line effects/no-direct-effect -- the theme class sits on <html>, outside React.
	useEffect(() => {
		const root = document.documentElement;
		root.classList.remove("light", "dark");
		root.classList.add(resolved);
	}, [resolved]);

	const value = useMemo<ThemeContextValue>(
		() => ({ theme, setTheme }),
		[theme, setTheme],
	);

	return (
		<ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
	);
}
