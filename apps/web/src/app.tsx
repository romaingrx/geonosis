import { i18n } from "@geonosis/i18n";
import type { NavigationBlockerOptions } from "@geonosis/ui/forms";
import { UIProvider } from "@geonosis/ui/providers/ui-provider";
import { I18nProvider, useLingui } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Block, RouterProvider } from "@tanstack/react-router";
import { usePreferences } from "./features/preferences/store";
import type { AppRouter } from "./router";

/** The app and the tests render this, so both have the same providers. */
export function App({ router }: { router: AppRouter }) {
	const theme = usePreferences((state) => state.theme);
	const setTheme = usePreferences((state) => state.setTheme);
	return (
		<I18nProvider i18n={i18n}>
			<QueryClientProvider client={router.options.context.queryClient}>
				<UIProvider
					theme={theme}
					onThemeChange={setTheme}
					renderNavigationBlocker={(when) => <LeaveBlocker {...when} />}
				>
					<Pages router={router} />
				</UIProvider>
			</QueryClientProvider>
		</I18nProvider>
	);
}

/** The page of an issue keeps its drafts while a conversation opens beside it. */
const LeaveBlocker = ({ shouldBlockFn, ...when }: NavigationBlockerOptions) => (
	<Block
		{...when}
		shouldBlockFn={async ({ current, next }) => {
			const stays =
				current.routeId === "/_app/issues/$number" &&
				current.pathname === next.pathname;
			return !stays && (await shouldBlockFn());
		}}
	/>
);

/** Most shared components take their text once, when they render, so a new
 *  language draws the pages again. */
function Pages({ router }: { router: AppRouter }) {
	const { i18n: active } = useLingui();
	return <RouterProvider key={active.locale} router={router} />;
}
