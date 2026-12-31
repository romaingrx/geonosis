import { i18n } from "@geonosis/i18n";
import { UIProvider } from "@geonosis/ui/providers/ui-provider";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Block, RouterProvider } from "@tanstack/react-router";
import type { AppRouter } from "./router";

/** The app and the tests render this, so both have the same providers. */
export function App({ router }: { router: AppRouter }) {
	return (
		<I18nProvider i18n={i18n}>
			<QueryClientProvider client={router.options.context.queryClient}>
				<UIProvider renderNavigationBlocker={(when) => <Block {...when} />}>
					<RouterProvider router={router} />
				</UIProvider>
			</QueryClientProvider>
		</I18nProvider>
	);
}
