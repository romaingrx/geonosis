import {
	type NavigateOptions,
	type StaticDataRouteOption,
	useMatch,
	useRouter,
} from "@tanstack/react-router";
import type { Destination } from "./destination";

interface AppRoute {
	to: NavigateOptions["to"];
	options: { staticData?: StaticDataRouteOption };
}

type LinkedDestination = Destination & { to: NavigateOptions["to"] };

/** The pages that a person can go to from anywhere, as their routes declare them. */
export function useDestinations(): LinkedDestination[] {
	const { routesById } = useRouter();
	// The spread gives the interface an index signature.
	return Object.values<AppRoute>({ ...routesById }).flatMap(
		({ to, options }) => {
			const destination = options.staticData?.destination;
			if (!destination) return [];
			if (to?.includes("$")) {
				throw new Error(
					`The page "${to}" needs a parameter, so no command can open it.`,
				);
			}
			return [{ ...destination, to }];
		},
	);
}

export function useDestination(path: NavigateOptions["to"]): Destination {
	const destination = useDestinations().find(({ to }) => to === path);
	if (destination === undefined) {
		throw new Error(`The page "${String(path)}" declares no destination.`);
	}
	return destination;
}

/** The destination that the page around the caller belongs to. */
export function useSection(): LinkedDestination | undefined {
	const { section, destination } = useMatch({
		strict: false,
		select: ({ staticData }) => staticData,
	});
	return useDestinations().find(({ to, command }) =>
		section === undefined ? command === destination?.command : to === section,
	);
}
