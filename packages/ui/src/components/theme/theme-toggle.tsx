import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import type { ComponentProps } from "react";
import { Button } from "../../ui/button";
import { nextResolvedTheme, THEMES } from "./theme";
import { useTheme } from "./use-theme";

export function ThemeToggle({
	size = "icon",
	variant = "outline",
	...props
}: Omit<ComponentProps<typeof Button>, "onClick" | "children">) {
	const { resolvedTheme, setTheme } = useTheme();
	const next = nextResolvedTheme(resolvedTheme);
	const NextIcon = THEMES[next].icon;

	return (
		<Button
			data-slot="theme-toggle"
			size={size}
			variant={variant}
			onClick={() => setTheme(next)}
			{...props}
		>
			<NextIcon className="size-4" />
			<span className="sr-only">{t`${i18n._(THEMES[next].label)} mode`}</span>
		</Button>
	);
}
