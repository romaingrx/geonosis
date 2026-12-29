import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import { ActionMenuCheckboxItem, ActionMenuSub } from "../action-menu";
import { THEME_NAMES, THEMES, type Theme } from "./theme";
import { useTheme } from "./use-theme";

interface ThemeSubmenuProps {
	/** Applies the picked theme. The menu does not call `setTheme` itself. */
	onSelect: (theme: Theme) => void;
}

/** The theme picker of an `ActionMenu`. */
export function ThemeSubmenu({ onSelect }: ThemeSubmenuProps) {
	const { theme } = useTheme();
	return (
		<ActionMenuSub label={t`Theme`} icon={THEMES[theme].icon}>
			{THEME_NAMES.map((name) => {
				const { icon: Icon, label } = THEMES[name];
				return (
					<ActionMenuCheckboxItem
						key={name}
						checked={theme === name}
						checkSide="right"
						onClick={() => onSelect(name)}
					>
						<Icon className="size-4" />
						{i18n._(label)}
					</ActionMenuCheckboxItem>
				);
			})}
		</ActionMenuSub>
	);
}
