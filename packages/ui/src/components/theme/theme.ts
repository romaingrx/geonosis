import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { LucideIconType } from "../../icons";
import {
	ThemeDarkIcon,
	ThemeLightIcon,
	ThemeSystemIcon,
} from "../../icons/theme";

type ResolvedTheme = "dark" | "light";

/** The themes, in the order that a picker shows them. */
const THEME_NAMES = ["light", "dark", "system"] as const;

type Theme = (typeof THEME_NAMES)[number];

interface ThemeConfig {
	icon: LucideIconType;
	label: MessageDescriptor;
}

const THEMES: Record<Theme, ThemeConfig> = {
	light: { icon: ThemeLightIcon, label: msg`Light` },
	dark: { icon: ThemeDarkIcon, label: msg`Dark` },
	system: { icon: ThemeSystemIcon, label: msg`System` },
};

function nextResolvedTheme(current: ResolvedTheme): ResolvedTheme {
	return current === "light" ? "dark" : "light";
}

export {
	type ResolvedTheme,
	type Theme,
	THEME_NAMES,
	THEMES,
	nextResolvedTheme,
};
