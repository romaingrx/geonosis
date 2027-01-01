import { type Locale, SUPPORTED_LOCALES } from "@geonosis/i18n";
import { type Theme, THEME_NAMES } from "@geonosis/ui/components/theme";
import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

const savedPreferences = z
	.object({
		theme: z.enum(THEME_NAMES).catch("system"),
		locale: z.enum(SUPPORTED_LOCALES).nullable().catch(null),
	})
	.partial()
	.catch({});

interface Preferences {
	theme: Theme;
	/** `null` follows the browser. */
	locale: Locale | null;
	setTheme: (theme: Theme) => void;
	setLocale: (locale: Locale | null) => void;
}

/** What a person chose for this browser. */
export const usePreferences = create<Preferences>()(
	persist(
		(set) => ({
			theme: "system",
			locale: null,
			setTheme: (theme) => set({ theme }),
			setLocale: (locale) => set({ locale }),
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
