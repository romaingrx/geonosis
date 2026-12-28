import type { ReactNode } from "react";
import type { ToasterProps } from "sonner";
import { ConfirmProvider } from "../components/confirm-dialog";
import { type Theme, ThemeProvider, useTheme } from "../components/theme";
import { TimeZoneProvider } from "../components/timezone";
import {
	type RenderNavigationBlocker,
	NavigationBlockerProvider,
} from "../forms/navigation-blocker";
import type { TimeFormat } from "../lib/date";
import type { TimeZone } from "../lib/timezone";
import { Toaster } from "../ui/sonner";
import { TooltipProvider } from "../ui/tooltip";

export interface UIProviderProps {
	children: ReactNode;
	/** Controlled theme. Pair with {@link onThemeChange}. */
	theme?: Theme;
	/** Controlled IANA timezone. `null` means browser timezone. */
	timeZone?: TimeZone | null;
	/** Controlled hour display preference. `null` means browser locale default. */
	timeFormat?: TimeFormat | null;
	/** Initial theme when {@link theme} is unset. */
	defaultTheme?: Theme;
	onThemeChange?: (theme: Theme) => void;
	toaster?: Omit<ToasterProps, "theme">;
	/** Router adapter. Omit it for applications without a router. */
	renderNavigationBlocker?: RenderNavigationBlocker;
}

/**
 * Root aggregator for every UI-layer provider. Controlled theme is
 * passed through — the app owns the persistence policy.
 */
export function UIProvider({
	children,
	theme,
	timeZone = null,
	timeFormat = null,
	defaultTheme = "system",
	onThemeChange,
	toaster,
	renderNavigationBlocker,
}: UIProviderProps) {
	return (
		<ThemeProvider
			theme={theme}
			defaultTheme={defaultTheme}
			onThemeChange={onThemeChange}
		>
			<TimeZoneProvider timeZone={timeZone} timeFormat={timeFormat}>
				<NavigationBlockerProvider
					renderNavigationBlocker={renderNavigationBlocker}
				>
					<ThemedToaster {...toaster} />
					<TooltipProvider>
						<ConfirmProvider>{children}</ConfirmProvider>
					</TooltipProvider>
				</NavigationBlockerProvider>
			</TimeZoneProvider>
		</ThemeProvider>
	);
}

function ThemedToaster(props: Omit<ToasterProps, "theme">) {
	const { theme } = useTheme();
	return <Toaster expand richColors theme={theme} {...props} />;
}
