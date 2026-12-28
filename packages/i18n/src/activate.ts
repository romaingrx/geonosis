// oxlint-disable-next-line typescript/triple-slash-reference -- an ambient `*.po` declaration cannot be imported; the reference brings it into every program that type-checks this file.
/// <reference path="./po.d.ts" />
import type { Messages } from "@lingui/core";
import { z } from "zod";
import { i18n, type Locale } from "./index";
import { formErrorMap } from "./zod";

/**
 * Static per-locale loaders so each catalog stays its own lazy chunk
 * under Vite; `@lingui/vite-plugin` compiles the `.po` file on import.
 * A `Record<Locale, …>` (not a template-string `import()`) keeps the
 * map exhaustive at the type level: adding a locale to
 * `SUPPORTED_LOCALES` fails compilation here until its catalog is
 * wired in.
 */
const CATALOG_LOADERS: Record<Locale, () => Promise<{ messages: Messages }>> = {
	en: () => import("./locales/en.po"),
	fr: () => import("./locales/fr.po"),
};

/**
 * Zod's own messages, in the same per-locale chunks. A schema states a
 * message only where the field needs its own; an empty input or a failed
 * pattern falls through to `formErrorMap`, and every other failure to this map,
 * which is the whole of the generated `@geonosis/api` schemas a form
 * validates against.
 */
const ZOD_LOCALES: Record<
	Locale,
	() => Promise<typeof import("zod/v4/locales/en.js")>
> = {
	en: () => import("zod/v4/locales/en.js"),
	fr: () => import("zod/v4/locales/fr.js"),
};

/**
 * Load the catalog for `locale`, activate it on the shared
 * `i18n` singleton and on Zod, and reflect the active language on
 * `<html lang>` (when a DOM exists — the module is also imported from
 * node-side tooling and tests without a document).
 */
export async function activateLocale(locale: Locale): Promise<void> {
	const [{ messages }, { default: zodLocale }] = await Promise.all([
		CATALOG_LOADERS[locale](),
		ZOD_LOCALES[locale](),
	]);
	i18n.loadAndActivate({ locale, messages });
	z.config({ ...zodLocale(), customError: formErrorMap });
	if (typeof document !== "undefined") {
		document.documentElement.lang = locale;
	}
}
