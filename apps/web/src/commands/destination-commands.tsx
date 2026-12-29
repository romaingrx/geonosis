import { commandSpec, useRegisterCommands } from "@geonosis/ui/commands";
import { useLingui } from "@lingui/react/macro";
import {
	type NavigateOptions,
	type StaticDataRouteOption,
	useNavigate,
	useRouter,
} from "@tanstack/react-router";
import { catalog } from "./catalog";

interface AppRoute {
	to: NavigateOptions["to"];
	options: { staticData?: StaticDataRouteOption };
}

export function DestinationCommands() {
	const { i18n } = useLingui();
	const { routesById } = useRouter();
	const navigate = useNavigate();
	useRegisterCommands(
		catalog.global,
		// The spread gives the interface an index signature.
		Object.values<AppRoute>({ ...routesById }).flatMap(({ to, options }) => {
			const destination = options.staticData?.destination;
			if (!destination) return [];
			if (to?.includes("$")) {
				throw new Error(
					`The page "${to}" needs a parameter, so no command can open it.`,
				);
			}
			const { title, icon, command } = destination;
			return [
				commandSpec(catalog.global, command, {
					label: i18n._(title),
					icon,
					run: () => navigate({ to }),
				}),
			];
		}),
	);
	return null;
}
