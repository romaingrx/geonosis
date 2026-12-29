import { type ComponentType, Suspense, useState } from "react";
import { useMountEffect } from "../../hooks/use-mount-effect";
import { lazyComponent } from "../../lib/lazy-component";

interface LazySurfaceProps {
	open: boolean;
}

export type LazySurface<P extends object> = ComponentType<
	P & LazySurfaceProps
> & {
	/** Fetches the code without a mount, for example on hover. */
	preload: () => Promise<unknown>;
};

/**
 * A surface that opens on a gesture, such as a dialog or a sheet, with its
 * code out of the first page. It mounts closed when the browser is idle, so
 * the first open animates, or at once on an earlier open. It stays mounted.
 */
export function lazySurface<P extends object>(
	load: () => Promise<ComponentType<P>>,
): LazySurface<P> {
	const Component = lazyComponent(load);

	function Surface(props: P & LazySurfaceProps) {
		const [mounted, setMounted] = useState(props.open);
		if (props.open && !mounted) setMounted(true);
		useMountEffect(() => onIdle(() => setMounted(true)));
		if (!mounted) return null;
		return (
			<Suspense fallback={null}>
				<Component {...props} />
			</Suspense>
		);
	}

	return Object.assign(Surface, { preload: load });
}

const IDLE_TIMEOUT_MS = 2000;

/** Also runs on a busy main thread, `IDLE_TIMEOUT_MS` later at most. */
function onIdle(callback: () => void): () => void {
	// Not every browser has `requestIdleCallback`.
	if ("requestIdleCallback" in window) {
		const handle = requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
		return () => cancelIdleCallback(handle);
	}
	const handle = setTimeout(callback, 1);
	return () => clearTimeout(handle);
}
