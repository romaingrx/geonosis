import { useContext } from "react";
import { ThemeContext } from "./theme-provider";
import { useResolvedTheme } from "./use-resolved-theme";

function useTheme() {
	const ctx = useContext(ThemeContext);
	if (!ctx) throw new Error("useTheme must be used within a ThemeProvider.");
	const resolvedTheme = useResolvedTheme(ctx.theme);
	return { theme: ctx.theme, resolvedTheme, setTheme: ctx.setTheme };
}

export { useTheme };
