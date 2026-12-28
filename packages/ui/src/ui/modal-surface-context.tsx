import { createContext, type ReactNode, useContext } from "react";

/**
 * Tells descendants that they are inside a sheet, a dialog, or a drawer. A
 * menu or a popover there defaults to `modal`, so a press outside it closes
 * only the menu or the popover, not the surface below.
 */

const ModalSurfaceContext = createContext(false);

export interface ModalSurfaceProviderProps {
	children: ReactNode;
}

export function ModalSurfaceProvider({ children }: ModalSurfaceProviderProps) {
	return (
		<ModalSurfaceContext.Provider value={true}>
			{children}
		</ModalSurfaceContext.Provider>
	);
}

export function useIsInsideModalSurface(): boolean {
	return useContext(ModalSurfaceContext);
}
