"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { useRender } from "@base-ui/react/use-render";
import { t } from "@lingui/core/macro";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { PanelLeftIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import {
	Drawer,
	DrawerDescription,
	DrawerOverlay,
	DrawerPortal,
	DrawerTitle,
} from "../../ui/drawer";
import { OverlayOutline } from "../../ui/heading";
import { ModalSurfaceProvider } from "../../ui/modal-surface-context";
import { OverlayLayerScope, useModalLayer } from "../../ui/overlay-layer";
import { Skeleton } from "../../ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
import { useSidebarResize } from "./use-sidebar-resize";

const SIDEBAR_WIDTH_DEFAULT = "16rem";
const SIDEBAR_WIDTH_MOBILE = "18rem";
const SIDEBAR_WIDTH_ICON = "3rem";
const SIDEBAR_MIN_WIDTH = "14rem";
const SIDEBAR_MAX_WIDTH = "22rem";
/**
 * Inset / floating variants: the outer gap between the sidebar
 * container edge and the visible sidebar pane. Must match the
 * `p-2` / `m-2` used by `SidebarInset`.
 */
const SIDEBAR_INSET_GAP = "0.5rem";
/**
 * Inset / floating variants: the rounded-corner radius of the main
 * pane. Must match the `rounded-xl` used by `SidebarInset`.
 */
const SIDEBAR_INSET_RADIUS = "0.75rem";
/**
 * Inset / floating variants: the rail line ends where the main pane's
 * rounded corners begin, so it never runs along a curve.
 */
const SIDEBAR_RAIL_CAP = `calc(${SIDEBAR_INSET_GAP} + ${SIDEBAR_INSET_RADIUS})`;
/** Inset / floating variants: the length of the fade at each rail line end. */
const SIDEBAR_RAIL_FADE = "1.5rem";

type SidebarContextProps = {
	state: "expanded" | "collapsed";
	open: boolean;
	setOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
	openMobile: boolean;
	setOpenMobile: (open: boolean | ((prev: boolean) => boolean)) => void;
	isMobile: boolean;
	toggleSidebar: () => void;
	/** User-resizable sidebar width. Persistence is the caller's concern. */
	width: string;
	setWidth: (width: string) => void;
	/** True while the user is actively dragging the rail. */
	isDraggingRail: boolean;
	setIsDraggingRail: (isDragging: boolean) => void;
};

/** The side of the sidebar that holds the component. */
const SidebarSideContext = React.createContext<"left" | "right">("left");

const SidebarContext = React.createContext<SidebarContextProps | null>(null);

function useSidebar() {
	const context = React.useContext(SidebarContext);
	if (!context) {
		throw new Error("useSidebar must be used within a SidebarProvider.");
	}

	return context;
}

interface SidebarProviderProps extends React.ComponentProps<"div"> {
	/** Controlled desktop open state. Pair with {@link onOpenChange}. */
	open?: boolean;
	/** Initial desktop open state when {@link open} is unset. */
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
	/** Controlled sidebar width (CSS length, e.g. "18rem"). Pair with {@link onWidthChange}. */
	width?: string;
	/** Initial width when {@link width} is unset. */
	defaultWidth?: string;
	onWidthChange?: (width: string) => void;
}

function SidebarProvider({
	open: openProp,
	defaultOpen = true,
	onOpenChange,
	width: widthProp,
	defaultWidth = SIDEBAR_WIDTH_DEFAULT,
	onWidthChange,
	className,
	style,
	children,
	...props
}: SidebarProviderProps) {
	const isMobile = useIsMobile();

	// Ephemeral state is internal — no persistence policy, no app
	// wiring. Persisted state (open, width) flows through the
	// controlled/uncontrolled props so the app owns the storage.
	const [openMobile, setOpenMobile] = React.useState(false);
	const [isDraggingRail, setIsDraggingRail] = React.useState(false);

	const [openUncontrolled, setOpenUncontrolled] = React.useState(defaultOpen);
	const open = openProp ?? openUncontrolled;
	const setOpen = React.useCallback(
		(value: boolean | ((prev: boolean) => boolean)) => {
			const next = typeof value === "function" ? value(open) : value;
			if (openProp === undefined) setOpenUncontrolled(next);
			onOpenChange?.(next);
		},
		[open, openProp, onOpenChange],
	);

	const [widthUncontrolled, setWidthUncontrolled] =
		React.useState(defaultWidth);
	const width = widthProp ?? widthUncontrolled;
	const setWidth = React.useCallback(
		(next: string) => {
			if (widthProp === undefined) setWidthUncontrolled(next);
			onWidthChange?.(next);
		},
		[widthProp, onWidthChange],
	);

	// Do not bind Cmd/Ctrl+B to this with a raw keydown listener. It competes
	// with the command layer: double fire, listener-order races, absent from
	// the shortcuts sheet, and invisible to the collision audit. Mount
	// `<ToggleSidebarCommand />` inside the provider instead.
	const toggleSidebar = React.useCallback(() => {
		if (isMobile) setOpenMobile((wasOpen) => !wasOpen);
		else setOpen((wasOpen) => !wasOpen);
	}, [isMobile, setOpen]);

	// We add a state so that we can do data-state="expanded" or "collapsed".
	// This makes it easier to style the sidebar with Tailwind classes.
	const state = open ? "expanded" : "collapsed";

	const contextValue = React.useMemo<SidebarContextProps>(
		() => ({
			state,
			open,
			setOpen,
			isMobile,
			openMobile,
			setOpenMobile,
			toggleSidebar,
			width,
			setWidth,
			isDraggingRail,
			setIsDraggingRail,
		}),
		[
			state,
			open,
			setOpen,
			isMobile,
			openMobile,
			// `setOpenMobile`, `setWidth`, `setIsDraggingRail` are
			// React.useState setters — stable identity across renders —
			// but listed explicitly to keep the exhaustive-deps rule happy
			// without an eslint-disable.
			setOpenMobile,
			toggleSidebar,
			width,
			setWidth,
			isDraggingRail,
			setIsDraggingRail,
		],
	);

	return (
		<SidebarContext.Provider value={contextValue}>
			<div
				data-slot="sidebar-wrapper"
				style={{
					"--sidebar-width": width,
					"--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
					"--sidebar-rail-cap": SIDEBAR_RAIL_CAP,
					"--sidebar-rail-fade": SIDEBAR_RAIL_FADE,
					...style,
				}}
				// Safari on iOS 26 draws no fixed content under its toolbar, but
				// `svh` reaches under it. A fixed frame ends at the toolbar, so
				// the end of a page stays visible. The insets repeat the padding
				// of `body`, which a fixed box ignores.
				className={cn(
					"group/sidebar-wrapper fixed inset-0 flex min-h-0 overflow-hidden pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] has-data-[variant=inset]:bg-sidebar",
					className,
				)}
				{...props}
			>
				{children}
			</div>
		</SidebarContext.Provider>
	);
}

function SidebarDrawerContent({
	side,
	children,
}: {
	side: "left" | "right";
	children: React.ReactNode;
}) {
	const modal = useModalLayer("drawer");
	return (
		<DrawerPortal>
			<DrawerOverlay {...modal.backdropProps} />
			<DrawerPrimitive.Viewport className="fixed inset-0 z-50">
				<DrawerPrimitive.Popup
					data-sidebar="sidebar"
					data-slot="sidebar"
					data-mobile="true"
					{...modal.popupProps}
					className={cn(
						"overlay-dim fixed inset-y-0 z-50 flex h-full w-(--sidebar-width) transform-[translateX(var(--drawer-swipe-movement-x))] flex-col bg-sidebar text-sidebar-foreground shadow-float outline-hidden transition-transform duration-240 ease-out data-ending-style:duration-160 data-swiping:duration-0 data-swiping:select-none",
						side === "left"
							? "left-0 border-r data-ending-style:transform-[translateX(calc(-100%-2px))] data-starting-style:transform-[translateX(calc(-100%-2px))]"
							: "right-0 border-l data-ending-style:transform-[translateX(calc(100%+2px))] data-starting-style:transform-[translateX(calc(100%+2px))]",
					)}
					style={{ "--sidebar-width": SIDEBAR_WIDTH_MOBILE }}
				>
					<OverlayOutline>
						<DrawerTitle className="sr-only">{t`Sidebar`}</DrawerTitle>
						<DrawerDescription className="sr-only">
							{t`Displays the mobile sidebar.`}
						</DrawerDescription>
						<DrawerPrimitive.Content className="flex size-full flex-col">
							<OverlayLayerScope layer={modal.layer}>
								<ModalSurfaceProvider>{children}</ModalSurfaceProvider>
							</OverlayLayerScope>
						</DrawerPrimitive.Content>
					</OverlayOutline>
				</DrawerPrimitive.Popup>
			</DrawerPrimitive.Viewport>
		</DrawerPortal>
	);
}

function Sidebar({
	side = "left",
	variant = "sidebar",
	collapsible = "offcanvas",
	className,
	children,
	...props
}: React.ComponentProps<"div"> & {
	side?: "left" | "right";
	variant?: "sidebar" | "floating" | "inset";
	collapsible?: "offcanvas" | "icon" | "none";
}) {
	const { isMobile, state, openMobile, setOpenMobile, isDraggingRail } =
		useSidebar();

	if (collapsible === "none") {
		return (
			<div
				data-slot="sidebar"
				className={cn(
					"flex h-full w-(--sidebar-width) flex-col bg-sidebar text-sidebar-foreground",
					className,
				)}
				{...props}
			>
				{children}
			</div>
		);
	}

	if (isMobile) {
		return (
			<Drawer
				open={openMobile}
				onOpenChange={setOpenMobile}
				swipeDirection={side}
			>
				<SidebarDrawerContent side={side}>{children}</SidebarDrawerContent>
			</Drawer>
		);
	}

	return (
		<div
			className="group peer hidden text-sidebar-foreground md:block"
			data-state={state}
			data-collapsible={state === "collapsed" ? collapsible : ""}
			data-variant={variant}
			data-side={side}
			data-dragging={isDraggingRail}
			data-slot="sidebar"
		>
			{/* This is what handles the sidebar gap on desktop */}
			<div
				data-slot="sidebar-gap"
				className={cn(
					"relative w-(--sidebar-width) bg-transparent",
					"group-data-[collapsible=offcanvas]:w-0",
					"group-data-[side=right]:rotate-180",
					variant === "floating" || variant === "inset"
						? "group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]"
						: "group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
				)}
			/>
			<div
				data-slot="sidebar-container"
				className={cn(
					"fixed inset-y-0 z-10 hidden w-(--sidebar-width) md:flex",
					side === "left"
						? "left-[env(safe-area-inset-left)] group-data-[collapsible=offcanvas]:-left-(--sidebar-width)"
						: "right-[env(safe-area-inset-right)] group-data-[collapsible=offcanvas]:-right-(--sidebar-width)",
					// Adjust the padding for floating and inset variants.
					variant === "floating" || variant === "inset"
						? "p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]"
						: "group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l",
					className,
				)}
				{...props}
			>
				<div
					data-sidebar="sidebar"
					data-slot="sidebar-inner"
					className="flex size-full flex-col bg-sidebar group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:border group-data-[variant=floating]:border-sidebar-border"
				>
					<SidebarSideContext.Provider value={side}>
						{children}
					</SidebarSideContext.Provider>
				</div>
			</div>
		</div>
	);
}

function SidebarTrigger({
	className,
	onClick,
	...props
}: React.ComponentProps<typeof Button>) {
	const { toggleSidebar } = useSidebar();

	return (
		<Button
			data-sidebar="trigger"
			data-slot="sidebar-trigger"
			variant="ghost"
			size="icon"
			className={cn("size-7", className)}
			onClick={(event) => {
				onClick?.(event);
				toggleSidebar();
			}}
			{...props}
		>
			<PanelLeftIcon />
			<span className="sr-only">{t`Toggle sidebar`}</span>
		</Button>
	);
}

function SidebarRail({
	className,
	enableDrag = true,
	...props
}: React.ComponentProps<"button"> & {
	/** Allow the user to drag the rail to resize the sidebar. */
	enableDrag?: boolean;
}) {
	const {
		toggleSidebar,
		setWidth,
		state,
		width,
		isDraggingRail,
		setIsDraggingRail,
	} = useSidebar();

	const side = React.useContext(SidebarSideContext);
	const { dragRef, handlePointerDown } = useSidebarResize({
		direction: side === "left" ? "right" : "left",
		enableDrag,
		currentWidth: width,
		onResize: setWidth,
		onToggle: toggleSidebar,
		isCollapsed: state === "collapsed",
		minResizeWidth: SIDEBAR_MIN_WIDTH,
		maxResizeWidth: SIDEBAR_MAX_WIDTH,
		setIsDraggingRail,
	});

	const collapsed = state === "collapsed";
	const hint = enableDrag
		? collapsed
			? t`Drag or click to expand`
			: t`Drag to resize, click to collapse`
		: collapsed
			? t`Click to expand`
			: t`Click to collapse`;

	return (
		<Tooltip disabled={isDraggingRail} trackCursorAxis="y">
			<TooltipTrigger
				render={
					<button
						ref={dragRef}
						data-sidebar="rail"
						data-slot="sidebar-rail"
						aria-label={t`Toggle sidebar`}
						tabIndex={-1}
						onPointerDown={handlePointerDown}
						// `touch-none` prevents the browser from treating the drag as
						// a scroll gesture on touch devices — the rail owns the gesture.
						style={{ touchAction: "none" }}
						className={cn(
							"absolute inset-y-0 z-20 hidden w-4 -translate-x-1/2 group-data-[side=left]:-right-4 group-data-[side=right]:left-0 after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] after:rounded-full after:transition-colors after:duration-160 after:ease-out group-data-[dragging=true]:after:bg-control! hover:after:bg-sidebar-border sm:flex",
							// The rail is centred on the main pane's edge. The line sits
							// just outside the pane, so it reads as the pane's border.
							"group-data-[side=left]:after:-translate-x-full",
							// The line fades out on the straight edge, before the main
							// pane's rounded corners, instead of stopping abruptly.
							"group-data-[variant=floating]:after:inset-y-(--sidebar-rail-cap) group-data-[variant=inset]:after:inset-y-(--sidebar-rail-cap)",
							"group-data-[variant=floating]:after:mask-[linear-gradient(transparent,black_var(--sidebar-rail-fade),black_calc(100%-var(--sidebar-rail-fade)),transparent)] group-data-[variant=inset]:after:mask-[linear-gradient(transparent,black_var(--sidebar-rail-fade),black_calc(100%-var(--sidebar-rail-fade)),transparent)]",
							"in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize",
							"[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize",
							"group-data-[collapsible=offcanvas]:translate-x-0 group-data-[collapsible=offcanvas]:after:left-full hover:group-data-[collapsible=offcanvas]:bg-sidebar",
							"[[data-side=left][data-collapsible=offcanvas]_&]:-right-2",
							"[[data-side=right][data-collapsible=offcanvas]_&]:-left-2",
							className,
						)}
						{...props}
					/>
				}
			/>
			<TooltipContent side={side === "left" ? "right" : "left"}>
				{hint}
			</TooltipContent>
		</Tooltip>
	);
}

function SidebarInset({ className, ...props }: React.ComponentProps<"main">) {
	return (
		<main
			data-slot="sidebar-inset"
			className={cn(
				// `min-w-0` is the critical bit: without it, a flex item
				// with `min-width: auto` is bounded below by its content's
				// min-content. Pages whose content has a wide intrinsic
				// minimum (a data table with many columns, a horizontal
				// scroll container with explicit width, …) would force
				// SidebarInset to grow past its allotted flex space and
				// push the page-level layout into horizontal overflow —
				// the very thing the inner `overflow-x-auto` was meant
				// to prevent. With `min-w-0` the flex algorithm honours
				// the sibling sidebar's reserved space and the inner
				// scroll container does its job.
				"relative flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-background",
				"md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:rounded-xl",
				// In dark mode the shadow does not show, so a hairline
				// separates the panel from the shell.
				"md:dark:peer-data-[variant=inset]:border",
				className,
			)}
			{...props}
		/>
	);
}

function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-header"
			data-sidebar="header"
			className={cn("flex flex-col gap-2 p-2", className)}
			{...props}
		/>
	);
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-footer"
			data-sidebar="footer"
			className={cn("flex flex-col gap-2 p-2", className)}
			{...props}
		/>
	);
}

function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-content"
			data-sidebar="content"
			className={cn(
				// The fade shows that more rows sit under the footer.
				"flex min-h-0 flex-1 scroll-fade-y scroll-py-(--scroll-fade-size) flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden",
				className,
			)}
			{...props}
		/>
	);
}

function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-group"
			data-sidebar="group"
			className={cn("relative flex w-full min-w-0 flex-col p-2", className)}
			{...props}
		/>
	);
}

function SidebarGroupLabel({
	className,
	render,
	...props
}: useRender.ComponentProps<"div">) {
	return useRender({
		defaultTagName: "div",
		render,
		props: {
			"data-slot": "sidebar-group-label",
			"data-sidebar": "group-label",
			className: cn(
				textVariants({ size: "caption", weight: "medium" }),
				"flex h-8 shrink-0 items-center rounded-md px-2 text-sidebar-foreground/70 ring-sidebar-ring outline-hidden focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0",
				"group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0",
				className,
			),
			...props,
		},
	});
}

function SidebarGroupContent({
	className,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-group-content"
			data-sidebar="group-content"
			className={cn(textVariants(), "w-full", className)}
			{...props}
		/>
	);
}

function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
	return (
		<ul
			data-slot="sidebar-menu"
			data-sidebar="menu"
			className={cn("flex w-full min-w-0 flex-col gap-1", className)}
			{...props}
		/>
	);
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<"li">) {
	return (
		<li
			data-slot="sidebar-menu-item"
			data-sidebar="menu-item"
			className={cn("group/menu-item relative", className)}
			{...props}
		/>
	);
}

const sidebarMenuButtonVariants = cva(
	cn(
		textVariants(),
		"peer/menu-button group/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left ring-sidebar-ring outline-hidden transition-colors group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-disabled aria-disabled:pointer-events-none aria-disabled:opacity-disabled data-popup-open:hover:bg-sidebar-accent data-popup-open:hover:text-sidebar-accent-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0",
	),
	{
		variants: {
			variant: {
				default: "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
				outline:
					"border border-sidebar-border bg-background hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
			},
			size: {
				// A row on a touch screen is as tall as a finger. The
				// collapsed icon row keeps its `size-8!`.
				default: cn(textVariants(), "h-8 pointer-coarse:h-11"),
				sm: cn(textVariants({ size: "caption" }), "h-7 pointer-coarse:h-11"),
				lg: cn(textVariants(), "h-12 group-data-[collapsible=icon]:p-0!"),
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

/** Resolve the tooltip surface for `SidebarMenuButton`. While collapsed,
 *  the tooltip absorbs the badge and shortcut chip (the inline trailing
 *  group is unmounted), so a string tooltip grows those adornments. */
function resolveMenuButtonTooltip({
	tooltip,
	isCollapsed,
	shortcut,
	badge,
}: {
	tooltip?: string | React.ComponentProps<typeof TooltipContent>;
	isCollapsed: boolean;
	shortcut?: React.ReactNode;
	badge?: React.ReactNode;
}): React.ComponentProps<typeof TooltipContent> | undefined {
	if (typeof tooltip === "string") {
		return isCollapsed && (shortcut != null || badge != null)
			? {
					children: (
						<span className="flex items-center gap-2">
							{tooltip}
							{badge}
							{shortcut}
						</span>
					),
				}
			: { children: tooltip };
	}
	if (tooltip) return tooltip;
	if (shortcut != null) {
		return isCollapsed ? { children: shortcut } : undefined;
	}
	return undefined;
}

/**
 * Sidebar row. Pair with `shortcut` and/or `badge` to advertise a
 * keyboard shortcut chip and a trailing badge (e.g. an entity count):
 * - collapsed sidebar → the tooltip shows the label + badge + Kbd chip
 * - expanded sidebar  → a trailing badge + Kbd chip group is
 *   auto-injected into the row. The chip shows only while the pointer
 *   or the keyboard focus is on the row, so a list of rows stays calm.
 *
 * The two surfaces are mutually exclusive by CSS, so each adornment is
 * always shown in exactly one place per sidebar state. The caller
 * supplies the shortcut node, for example `<CommandShortcut>`.
 */
function SidebarMenuButton({
	render,
	isActive = false,
	variant = "default",
	size = "default",
	tooltip,
	shortcut,
	badge,
	children,
	className,
	...props
}: useRender.ComponentProps<"button"> & {
	isActive?: boolean;
	tooltip?: string | React.ComponentProps<typeof TooltipContent>;
	shortcut?: React.ReactNode;
	badge?: React.ReactNode;
} & VariantProps<typeof sidebarMenuButtonVariants>) {
	const { isMobile, state } = useSidebar();

	// Trailing adornments mount in exactly one surface — gated on sidebar
	// state, not CSS — so a query-backed badge/shortcut subscribes once:
	// the inline group while expanded, the hover tooltip while collapsed.
	// `shrink-0` keeps the title span (which carries its own `truncate`)
	// absorbing all the squeeze.
	// The drawer of a phone is always expanded.
	const isCollapsed = state === "collapsed" && !isMobile;
	const trailingGroup =
		!isCollapsed && (badge != null || shortcut != null) ? (
			<div
				data-slot="sidebar-menu-button-trailing"
				className="ml-auto flex shrink-0 items-center gap-1"
			>
				{badge}
				{shortcut != null && (
					<span
						data-slot="sidebar-menu-button-shortcut"
						className="hidden group-hover/menu-button:flex group-focus-visible/menu-button:flex"
					>
						{shortcut}
					</span>
				)}
			</div>
		) : null;

	const button = useRender({
		defaultTagName: "button",
		render,
		props: {
			"data-slot": "sidebar-menu-button",
			"data-sidebar": "menu-button",
			"data-size": size,
			"data-active": isActive,
			className: cn(sidebarMenuButtonVariants({ variant, size }), className),
			...props,
			children: trailingGroup ? (
				<>
					{children}
					{trailingGroup}
				</>
			) : (
				children
			),
		},
	});

	// The tooltip only surfaces while collapsed (see `disabled` below), so it
	// carries the badge/shortcut only then — keeping them mounted once.
	const resolvedTooltip = resolveMenuButtonTooltip({
		tooltip,
		isCollapsed,
		shortcut,
		badge,
	});

	if (!resolvedTooltip) {
		return button;
	}

	return (
		<Tooltip disabled={!isCollapsed}>
			<TooltipTrigger delay="quick" render={button} />
			<TooltipContent side="right" align="center" {...resolvedTooltip} />
		</Tooltip>
	);
}

/** Centres a trailing action on the 44 px row of a touch screen. */
const TOUCH_ROW_TRAILING_TOP =
	"pointer-coarse:peer-data-[size=default]/menu-button:top-3 pointer-coarse:peer-data-[size=sm]/menu-button:top-3";

function SidebarMenuAction({
	className,
	render,
	showOnHover = false,
	...props
}: useRender.ComponentProps<"button"> & {
	showOnHover?: boolean;
}) {
	return useRender({
		defaultTagName: "button",
		render,
		props: {
			"data-slot": "sidebar-menu-action",
			"data-sidebar": "menu-action",
			className: cn(
				"absolute top-1.5 right-1 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform peer-hover/menu-button:text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0",
				"touch-hit-area",
				"peer-data-[size=sm]/menu-button:top-1",
				"peer-data-[size=default]/menu-button:top-1.5",
				TOUCH_ROW_TRAILING_TOP,
				"peer-data-[size=lg]/menu-button:top-2.5",
				"group-data-[collapsible=icon]:hidden",
				showOnHover &&
					"group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 peer-data-[active=true]/menu-button:text-sidebar-accent-foreground data-popup-open:opacity-100 md:opacity-0",
				className,
			),
			...props,
		},
	});
}

function SidebarMenuSkeleton({
	className,
	showIcon = false,
	...props
}: React.ComponentProps<"div"> & {
	showIcon?: boolean;
}) {
	// Random width between 50 to 90%.
	const [width] = React.useState(
		() => `${Math.floor(Math.random() * 40) + 50}%`,
	);

	return (
		<div
			data-slot="sidebar-menu-skeleton"
			data-sidebar="menu-skeleton"
			className={cn("flex h-8 items-center gap-2 rounded-md px-2", className)}
			{...props}
		>
			{showIcon && (
				<Skeleton
					className="size-4 rounded-md"
					data-sidebar="menu-skeleton-icon"
				/>
			)}
			<Skeleton
				className="h-4 max-w-(--skeleton-width) flex-1"
				data-sidebar="menu-skeleton-text"
				style={{ "--skeleton-width": width }}
			/>
		</div>
	);
}

function SidebarMenuSub({ className, ...props }: React.ComponentProps<"ul">) {
	return (
		<ul
			data-slot="sidebar-menu-sub"
			data-sidebar="menu-sub"
			className={cn(
				"mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5",
				"group-data-[collapsible=icon]:hidden",
				className,
			)}
			{...props}
		/>
	);
}

function SidebarMenuSubItem({
	className,
	...props
}: React.ComponentProps<"li">) {
	return (
		<li
			data-slot="sidebar-menu-sub-item"
			data-sidebar="menu-sub-item"
			className={cn("group/menu-sub-item relative", className)}
			{...props}
		/>
	);
}

function SidebarMenuSubButton({
	render,
	size = "md",
	isActive = false,
	badge,
	children,
	className,
	...props
}: useRender.ComponentProps<"a"> & {
	size?: "sm" | "md";
	isActive?: boolean;
	badge?: React.ReactNode;
}) {
	// Same trailing-badge contract as `SidebarMenuButton`. Sub-rows are
	// hidden as a whole in icon-collapsed mode, so there is no tooltip
	// counterpart here.
	return useRender({
		defaultTagName: "a",
		render,
		props: {
			"data-slot": "sidebar-menu-sub-button",
			"data-sidebar": "menu-sub-button",
			"data-size": size,
			"data-active": isActive,
			className: cn(
				"flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground ring-sidebar-ring outline-hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-disabled aria-disabled:pointer-events-none aria-disabled:opacity-disabled pointer-coarse:h-11 [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-accent-foreground",
				"data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground",
				size === "sm" && textVariants({ size: "caption" }),
				size === "md" && textVariants(),
				"group-data-[collapsible=icon]:hidden",
				className,
			),
			...props,
			children:
				badge == null ? (
					children
				) : (
					<>
						{children}
						<div
							data-slot="sidebar-menu-button-trailing"
							className="ml-auto flex shrink-0 items-center"
						>
							{badge}
						</div>
					</>
				),
		},
	});
}

export {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarInset,
	SidebarMenu,
	SidebarMenuAction,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSkeleton,
	SidebarMenuSub,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
	SidebarProvider,
	SidebarRail,
	SidebarTrigger,
	useSidebar,
};
