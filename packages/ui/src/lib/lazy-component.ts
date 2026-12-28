import { type ComponentType, type LazyExoticComponent, lazy } from "react";

/**
 * `React.lazy` for a named export:
 * `lazyComponent(() => import("./chart").then((m) => m.Chart))`.
 */
export function lazyComponent<P extends object>(
	load: () => Promise<ComponentType<P>>,
): LazyExoticComponent<ComponentType<P>> {
	return lazy(async () => ({ default: await load() }));
}

/** A `lazyComponent` that can also fetch its code before the first render,
 *  for example when a member points at a link to it. */
export function preloadableComponent<P extends object>(
	load: () => Promise<ComponentType<P>>,
): LazyExoticComponent<ComponentType<P>> & { preload: () => void } {
	return Object.assign(lazyComponent(load), {
		preload: (): void => void load(),
	});
}
