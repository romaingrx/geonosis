import { createContext, type ReactNode, use } from "react";

export interface NavigationBlockerOptions {
	/** Resolves `true` to stop the navigation. */
	shouldBlockFn: () => Promise<boolean>;
	enableBeforeUnload: () => boolean;
}

/** Renders the element of the app that blocks a navigation while it is
 *  mounted. */
export type RenderNavigationBlocker = (
	options: NavigationBlockerOptions,
) => ReactNode;

const renderNoNavigationBlocker: RenderNavigationBlocker = () => null;

const NavigationBlockerContext = createContext<RenderNavigationBlocker>(
	renderNoNavigationBlocker,
);

export function NavigationBlockerProvider({
	renderNavigationBlocker = renderNoNavigationBlocker,
	children,
}: {
	renderNavigationBlocker?: RenderNavigationBlocker;
	children: ReactNode;
}) {
	return (
		<NavigationBlockerContext value={renderNavigationBlocker}>
			{children}
		</NavigationBlockerContext>
	);
}

/** Blocks a navigation with the blocker of the app while it is mounted. */
export function NavigationBlocker(options: NavigationBlockerOptions) {
	return use(NavigationBlockerContext)(options);
}
