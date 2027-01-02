import { ThemeRadioGroup, useTheme } from "@geonosis/ui/components/theme";
import { PreferencesIcon } from "@geonosis/ui/icons";
import {
	SettingsGroup,
	SettingsRow,
	SettingsSection,
} from "@geonosis/ui/patterns/settings";
import { TitledPageHeader } from "@geonosis/ui/patterns/titled-page-header";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { createFileRoute } from "@tanstack/react-router";
import { catalog } from "../../../commands/catalog";
import { Page } from "../../../components/page";
import { LanguageControl } from "../../../features/preferences/language-control";

export const Route = createFileRoute("/_app/settings/preferences")({
	staticData: {
		destination: {
			title: msg`Preferences`,
			icon: PreferencesIcon,
			command: catalog.commands.global.goToPreferences,
		},
		section: "/settings",
	},
	component: PreferencesRoute,
});

function PreferencesRoute() {
	const { t } = useLingui();
	const { setTheme } = useTheme();
	const title = t`Preferences`;
	return (
		<Page title={title} place={title} width="narrow">
			<TitledPageHeader
				title={title}
				description={t`Saved in this browser only.`}
			/>
			<SettingsSection>
				<SettingsGroup>
					<SettingsRow title={t`Theme`} align="start">
						<ThemeRadioGroup onValueChange={setTheme} />
					</SettingsRow>
					<SettingsRow
						title={t`Language`}
						description={t`Auto follows your browser.`}
					>
						<LanguageControl />
					</SettingsRow>
				</SettingsGroup>
			</SettingsSection>
		</Page>
	);
}
