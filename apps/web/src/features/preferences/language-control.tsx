import { type Locale, SUPPORTED_LOCALES } from "@geonosis/i18n";
import { activateLocale } from "@geonosis/i18n/activate";
import { resolveInitialLocale } from "@geonosis/i18n/detect";
import { SegmentedControl } from "@geonosis/ui/components/segmented-control";
import { Text } from "@geonosis/ui/components/text";
import { useLingui } from "@lingui/react/macro";
import { useMutation } from "@tanstack/react-query";
import { usePreferences } from "./store";

// oxlint-disable-next-line lingui/no-unlocalized-strings -- each language keeps its own name, so a person always finds theirs.
const NAMES: Record<Locale, string> = { en: "English", fr: "Français" };

const AUTO = "auto";

const LANGUAGES = SUPPORTED_LOCALES.map((value) => ({
	value,
	label: NAMES[value],
}));

export function LanguageControl() {
	const { t } = useLingui();
	const locale = usePreferences((state) => state.locale);
	const setLocale = usePreferences((state) => state.setLocale);
	const { mutate, isError, isPending, variables } = useMutation({
		mutationFn: async (next: Locale | null) => {
			await activateLocale(resolveInitialLocale(next));
			setLocale(next);
		},
		// One after the other, so the last choice stays.
		scope: { id: "language" },
		// The default waits for a connection and shows no error meanwhile.
		networkMode: "always",
	});
	return (
		<div className="flex flex-col gap-1">
			<SegmentedControl
				aria-label={t`Language`}
				size="md"
				value={(isPending ? variables : locale) ?? AUTO}
				options={[{ value: AUTO, label: t`Auto` }, ...LANGUAGES]}
				onChange={(next) => mutate(next === AUTO ? null : next)}
			/>
			{isError && (
				<Text as="p" role="alert" size="caption" className="text-destructive">
					{t`The language did not load. Check your connection, then try again.`}
				</Text>
			)}
		</div>
	);
}
