import * as React from "react";
import { useEventListener } from "../../hooks/use-event-listener";

const PX_PER_REM = 16;
/** A shorter move is a click, in px. */
const DRAG_START_PX = 5;
/** A drag below this share of the smallest width collapses the sidebar. */
const COLLAPSE_RATIO = 0.5;
/** A drag over this share of the smallest width expands the sidebar. */
const EXPAND_RATIO = 0.2;
/** The time after a toggle in which a drag does not toggle again. */
const TOGGLE_COOLDOWN_MS = 200;

interface UseSidebarResizeArgs {
	/** The side of the window that holds the sidebar. */
	side: "left" | "right";
	isCollapsed: boolean;
	/** The limits of the width, in rem. */
	minWidth: number;
	maxWidth: number;
	/** Receives each width of a drag, such as "16.5rem". */
	onResize: (width: string) => void;
	/** A click, or a drag past a threshold, toggles the sidebar. */
	onToggle: () => void;
	onDraggingChange: (isDragging: boolean) => void;
}

interface Drag {
	isMoving: boolean;
	/** The last toggle of this drag, or its start. */
	toggleX: number;
	toggledAt: number;
}

/**
 * Pointer-driven width of a sidebar rail: a drag resizes, collapses or
 * expands the sidebar, and a click toggles it.
 *
 * Ported with adaptations from
 * https://github.com/lumpinif/shadcn-resizable-sidebar (MIT).
 */
export function useSidebarResize({
	side,
	isCollapsed,
	minWidth,
	maxWidth,
	onResize,
	onToggle,
	onDraggingChange,
}: UseSidebarResizeArgs) {
	const drag = React.useRef<Drag | null>(null);

	const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
		if (event.button !== 0) return;
		drag.current = {
			isMoving: false,
			toggleX: event.clientX,
			toggledAt: 0,
		};
		// Pointer capture keeps `pointermove` flowing even if the
		// cursor exits the rail element mid-drag. The browser
		// automatically releases on pointerup / pointercancel.
		event.currentTarget.setPointerCapture(event.pointerId);
		event.preventDefault();
	};

	const handlePointerMove = ({ clientX }: PointerEvent) => {
		const current = drag.current;
		if (current === null) return;
		if (
			!current.isMoving &&
			Math.abs(clientX - current.toggleX) > DRAG_START_PX
		) {
			current.isMoving = true;
			onDraggingChange(true);
		}
		if (!current.isMoving) return;

		const width =
			(side === "left" ? clientX : window.innerWidth - clientX) / PX_PER_REM;
		const widened =
			((side === "left" ? 1 : -1) * (clientX - current.toggleX)) / PX_PER_REM;
		const crossed = isCollapsed
			? widened > minWidth * EXPAND_RATIO
			: widened <= 0 && width <= minWidth * COLLAPSE_RATIO;
		const now = Date.now();
		const toggles = crossed && now - current.toggledAt > TOGGLE_COOLDOWN_MS;
		if (toggles) {
			onToggle();
			current.toggleX = clientX;
			current.toggledAt = now;
		}
		// The width follows the pointer while the sidebar is open, or opens now.
		if (isCollapsed === toggles) {
			const clamped = Math.max(minWidth, Math.min(maxWidth, width));
			onResize(`${clamped.toFixed(1)}rem`);
		}
	};

	const handlePointerEnd = () => {
		if (drag.current === null) return;
		if (!drag.current.isMoving) onToggle();
		drag.current = null;
		onDraggingChange(false);
	};

	useEventListener(document, "pointermove", handlePointerMove);
	useEventListener(document, "pointerup", handlePointerEnd);
	useEventListener(document, "pointercancel", handlePointerEnd);

	return handlePointerDown;
}
