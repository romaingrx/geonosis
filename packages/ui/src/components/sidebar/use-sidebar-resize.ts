import * as React from "react";
import { useEventListener } from "../../hooks/use-event-listener";

export interface UseSidebarResizeProps {
	/** Which edge the drag handle lives on. */
	direction?: "left" | "right";
	/** The current sidebar width (CSS dimension string, e.g. "16rem"). */
	currentWidth: string;
	/**
	 * Callback invoked with the next width during drag. Persistence
	 * (localStorage, a server) is the
	 * caller's concern — this hook is purely drag geometry.
	 */
	onResize: (width: string) => void;
	/** Callback invoked on a pure click (no drag) or on auto-toggle. */
	onToggle?: () => void;
	/** Whether the sidebar is collapsed (zero-width for drag purposes). */
	isCollapsed?: boolean;
	minResizeWidth?: string;
	maxResizeWidth?: string;
	/** Auto-collapse when the drag crosses `minResizeWidth * threshold`. */
	enableAutoCollapse?: boolean;
	autoCollapseThreshold?: number;
	/** Ratio of `minResizeWidth` the user must drag to auto-expand from collapsed. */
	expandThreshold?: number;
	enableDrag?: boolean;
	setIsDraggingRail?: (isDragging: boolean) => void;
	/** True for sidebars that aren't anchored to the viewport edge. */
	isNested?: boolean;
	/** Whether a click (no drag) toggles via `onToggle`. */
	enableToggle?: boolean;
}

interface WidthUnit {
	value: number;
	unit: "rem" | "px";
}

function parseWidth(width: string): WidthUnit {
	const unit = width.endsWith("rem") ? "rem" : "px";
	const value = Number.parseFloat(width);
	return { value, unit };
}

function toPx(width: string): number {
	const { value, unit } = parseWidth(width);
	return unit === "rem" ? value * 16 : value;
}

function formatWidth(value: number, unit: "rem" | "px"): string {
	return `${unit === "rem" ? value.toFixed(1) : Math.round(value)}${unit}`;
}

function clampAndFormat(
	widthPx: number,
	minWidthPx: number,
	maxWidthPx: number,
	unit: "rem" | "px",
): string {
	const clampedPx = Math.max(minWidthPx, Math.min(maxWidthPx, widthPx));
	return formatWidth(unit === "rem" ? clampedPx / 16 : clampedPx, unit);
}

function shouldAutoCollapse(
	currentDragWidth: number,
	minWidthPx: number,
	autoCollapseThreshold: number,
): boolean {
	if (autoCollapseThreshold <= 1.0) {
		return currentDragWidth <= minWidthPx * autoCollapseThreshold;
	}
	if (currentDragWidth > minWidthPx) return false;
	const extraDragNeeded = minWidthPx * (autoCollapseThreshold - 1.0);
	const distanceBeyondMin = minWidthPx - currentDragWidth;
	return distanceBeyondMin >= extraDragNeeded;
}

/**
 * Pointer-driven width controller for a resizable sidebar rail. Handles
 * drag, click-to-toggle, auto-collapse when dragged past a threshold,
 * and auto-expand when dragged out of a collapsed state. Every width
 * change is pushed to ``onResize``; persistence is the caller's
 * concern.
 *
 * Ported with minor adaptations from
 * https://github.com/lumpinif/shadcn-resizable-sidebar (MIT).
 */
export function useSidebarResize({
	direction = "right",
	currentWidth,
	onResize,
	onToggle,
	isCollapsed = false,
	minResizeWidth = "14rem",
	maxResizeWidth = "22rem",
	enableToggle = true,
	enableAutoCollapse = true,
	autoCollapseThreshold = 1.5,
	expandThreshold = 0.2,
	enableDrag = true,
	setIsDraggingRail = () => {},
	isNested = false,
}: UseSidebarResizeProps) {
	const dragRef = React.useRef<HTMLButtonElement>(null);
	const startWidth = React.useRef(0);
	const startX = React.useRef(0);
	const isDragging = React.useRef(false);
	const isInteractingWithRail = React.useRef(false);
	const lastDragDirection = React.useRef<"expand" | "collapse" | null>(null);
	const lastTogglePoint = React.useRef(0);
	const toggleCooldown = React.useRef(false);
	const lastToggleTime = React.useRef(0);
	const dragDistanceFromToggle = React.useRef(0);
	const railRect = React.useRef<DOMRect | null>(null);

	const minWidthPx = React.useMemo(
		() => toPx(minResizeWidth),
		[minResizeWidth],
	);
	const maxWidthPx = React.useMemo(
		() => toPx(maxResizeWidth),
		[maxResizeWidth],
	);

	const isIncreasingWidth = React.useCallback(
		(currentX: number, referenceX: number): boolean =>
			direction === "left" ? currentX < referenceX : currentX > referenceX,
		[direction],
	);

	const calculateWidth = React.useCallback(
		(
			e: PointerEvent,
			initialX: number,
			initialWidth: number,
			currentRailRect: DOMRect | null,
		): number => {
			if (isNested && currentRailRect) {
				const deltaX = e.clientX - initialX;
				return direction === "left"
					? initialWidth - deltaX
					: initialWidth + deltaX;
			}
			return direction === "left" ? window.innerWidth - e.clientX : e.clientX;
		},
		[direction, isNested],
	);

	const handlePointerDown = React.useCallback(
		(e: React.PointerEvent<HTMLButtonElement>) => {
			if (e.button !== 0) return;
			isInteractingWithRail.current = true;
			if (!enableDrag) return;

			const currentWidthPx = isCollapsed ? 0 : toPx(currentWidth);
			startWidth.current = currentWidthPx;
			startX.current = e.clientX;
			lastTogglePoint.current = e.clientX;
			lastDragDirection.current = null;
			toggleCooldown.current = false;
			lastToggleTime.current = 0;
			dragDistanceFromToggle.current = 0;

			if (isNested && dragRef.current) {
				railRect.current = dragRef.current.getBoundingClientRect();
			} else {
				railRect.current = null;
			}

			// Pointer capture keeps `pointermove` flowing even if the
			// cursor exits the rail element mid-drag. The browser
			// automatically releases on pointerup / pointercancel.
			e.currentTarget.setPointerCapture(e.pointerId);
			e.preventDefault();
		},
		[enableDrag, isCollapsed, currentWidth, isNested],
	);

	const markToggled = (e: PointerEvent, now: number) => {
		lastTogglePoint.current = e.clientX;
		toggleCooldown.current = true;
		lastToggleTime.current = now;
	};

	const tryAutoCollapse = (
		e: PointerEvent,
		currentDragDirection: "expand" | "collapse",
		currentRailRect: DOMRect | null,
		now: number,
	): boolean => {
		if (!enableAutoCollapse || !onToggle || isCollapsed) return false;
		if (currentDragDirection !== "collapse") return false;

		const currentDragWidth = calculateWidth(
			e,
			startX.current,
			startWidth.current,
			currentRailRect,
		);
		if (
			!shouldAutoCollapse(currentDragWidth, minWidthPx, autoCollapseThreshold)
		) {
			return false;
		}

		onToggle();
		markToggled(e, now);
		return true;
	};

	const tryAutoExpand = (
		e: PointerEvent,
		currentDragDirection: "expand" | "collapse",
		currentRailRect: DOMRect | null,
		now: number,
	): boolean => {
		const { unit } = parseWidth(currentWidth);
		if (!onToggle || !isCollapsed) return false;
		if (
			currentDragDirection !== "expand" ||
			dragDistanceFromToggle.current <= minWidthPx * expandThreshold
		) {
			return false;
		}

		onToggle();
		const initialWidth = calculateWidth(
			e,
			startX.current,
			startWidth.current,
			currentRailRect,
		);
		onResize(clampAndFormat(initialWidth, minWidthPx, maxWidthPx, unit));
		markToggled(e, now);
		return true;
	};

	const handlePointerMove = (e: PointerEvent) => {
		if (!isInteractingWithRail.current) return;

		const deltaX = Math.abs(e.clientX - startX.current);
		if (!isDragging.current && deltaX > 5) {
			isDragging.current = true;
			setIsDraggingRail(true);
		}
		if (!isDragging.current) return;

		const { unit } = parseWidth(currentWidth);

		let currentRailRect = railRect.current;
		if (isNested && dragRef.current) {
			currentRailRect = dragRef.current.getBoundingClientRect();
		}

		const currentDragDirection = isIncreasingWidth(
			e.clientX,
			lastTogglePoint.current,
		)
			? "expand"
			: "collapse";

		if (lastDragDirection.current !== currentDragDirection) {
			lastDragDirection.current = currentDragDirection;
		}

		dragDistanceFromToggle.current = Math.abs(
			e.clientX - lastTogglePoint.current,
		);

		const now = Date.now();
		if (toggleCooldown.current && now - lastToggleTime.current > 200) {
			toggleCooldown.current = false;
		}

		if (
			!toggleCooldown.current &&
			(tryAutoCollapse(e, currentDragDirection, currentRailRect, now) ||
				tryAutoExpand(e, currentDragDirection, currentRailRect, now))
		) {
			return;
		}

		if (isCollapsed) return;

		const newWidthPx = calculateWidth(
			e,
			startX.current,
			startWidth.current,
			currentRailRect,
		);
		onResize(clampAndFormat(newWidthPx, minWidthPx, maxWidthPx, unit));
	};

	const handlePointerEnd = () => {
		if (!isInteractingWithRail.current) return;

		// Pure click → toggle
		if (!isDragging.current && onToggle && enableToggle) {
			onToggle();
		}

		isDragging.current = false;
		isInteractingWithRail.current = false;
		lastDragDirection.current = null;
		lastTogglePoint.current = 0;
		toggleCooldown.current = false;
		lastToggleTime.current = 0;
		dragDistanceFromToggle.current = 0;
		railRect.current = null;
		setIsDraggingRail(false);
	};

	useEventListener(document, "pointermove", handlePointerMove);
	useEventListener(document, "pointerup", handlePointerEnd);
	useEventListener(document, "pointercancel", handlePointerEnd);

	return { dragRef, isDragging, handlePointerDown };
}
