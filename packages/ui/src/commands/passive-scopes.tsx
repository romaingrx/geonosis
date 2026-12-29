import { createContext, type ReactNode, useContext } from "react";
import { type OverlayLayer, useOverlayLayer } from "../ui/overlay-layer";

/** The overlay layer of the nearest `PassiveScopes`. `undefined` outside one. */
const PassiveLayerContext = createContext<OverlayLayer | null | undefined>(
	undefined,
);

/**
 * Its children register their commands, but their scopes do not become
 * active on the layer of this boundary. Thus the scope of the page keeps
 * the keys, and two scope chains never share one layer. The
 * buttons and the menus of the children still run their commands, and an
 * overlay that a child opens activates its scopes as usual.
 */
export function PassiveScopes({ children }: { children: ReactNode }) {
	const overlay = useOverlayLayer();
	return <PassiveLayerContext value={overlay}>{children}</PassiveLayerContext>;
}

/** The layer on which `useActivateScope` must not activate a scope. */
export function usePassiveLayer(): OverlayLayer | null | undefined {
	return useContext(PassiveLayerContext);
}
