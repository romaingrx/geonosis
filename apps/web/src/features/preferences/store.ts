import { type Locale, SUPPORTED_LOCALES } from "@geonosis/i18n";
import { DIFF_LAYOUTS, type DiffLayout } from "@geonosis/ui/components/diff";
import { type Theme, THEME_NAMES } from "@geonosis/ui/components/theme";
import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

const savedPreferences = z
	.object({
		theme: z.enum(THEME_NAMES).catch("system"),
		locale: z.enum(SUPPORTED_LOCALES).nullable().catch(null),
		diffLayout: z.enum(DIFF_LAYOUTS).catch("unified"),
	})
	.partial()
	.catch({});

interface Preferences {
	theme: Theme;
	/** `null` follows the browser. */
	locale: Locale | null;
	diffLayout: DiffLayout;
	setTheme: (theme: Theme) => void;
	setLocale: (locale: Locale | null) => void;
	setDiffLayout: (diffLayout: DiffLayout) => void;
}

/** What a person chose for this browser. */
export const usePreferences = create<Preferences>()(
	persist(
		(set) => ({
			theme: "system",
			locale: null,
			diffLayout: "unified",
			setTheme: (theme) => set({ theme }),
			setLocale: (locale) => set({ locale }),
			setDiffLayout: (diffLayout) => set({ diffLayout }),
		}),
		{
			name: "geonosis.preferences",
			merge: (saved, current) => ({
				...current,
				...savedPreferences.parse(saved),
			}),
		},
	),
);
