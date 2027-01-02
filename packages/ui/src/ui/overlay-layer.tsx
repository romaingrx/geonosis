import {
	createContext,
	type ReactNode,
	type RefObject,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createStore, useStore } from "zustand";

const MODAL_KINDS = ["alert-dialog", "dialog", "drawer", "sheet"] as const;

/** An overlay with a scrim. Its content uses `useModalLayer`. */
export type ModalKind = (typeof MODAL_KINDS)[number];

/** An overlay with no scrim. Its content uses `OverlayLayerProvider`. */
export type PopupKind = "menu" | "popover" | "select";

export type OverlayKind = ModalKind | PopupKind;

/** One open overlay. The command registry reads the stack. */
export interface OverlayLayer {
	readonly kind: OverlayKind;
	/** The overlay that holds this one in the React tree. */
	readonly parent: OverlayLayer | null;
	/** `null` in `UrlOverlay`: the navigation itself closes the overlay. */
	readonly closeOnBack: (() => void) | null;
}

function isInside(layer: OverlayLayer, ancestor: OverlayLayer): boolean {
	for (let p = layer.parent; p !== null; p = p.parent) {
		if (p === ancestor) return true;
	}
	return false;
}

/**
 * Nested overlays that mount together push inner first, because React
 * runs child effects first. So a layer goes under the layers inside it.
 */
function push(
	layers: ReadonlyArray<OverlayLayer>,
	layer: OverlayLayer,
): ReadonlyArray<OverlayLayer> {
	const index = layers.findIndex((other) => isInside(other, layer));
	if (index === -1) return [...layers, layer];
	return [...layers.slice(0, index), layer, ...layers.slice(index)];
}

interface OverlayStackState {
	/** Bottom first. The overlay that opened last is on top. */
	readonly layers: ReadonlyArray<OverlayLayer>;
}

export const overlayStack = createStore<OverlayStackState>()(() => ({
	layers: [],
}));

const OverlayLayerContext = createContext<OverlayLayer | null>(null);

interface OverlayRoot {
	/**
	 * Base UI keeps the popup mounted while it animates out. So the layer
	 * follows this state, not the mount.
	 */
	readonly open: boolean;
	readonly closeOnBack: OverlayLayer["closeOnBack"];
}

const OverlayRootContext = createContext<OverlayRoot | null>(null);

function useOverlayRoot(): OverlayRoot {
	const root = useContext(OverlayRootContext);
	if (root === null) {
		throw new Error("An overlay content must be inside OverlayOpenProvider");
	}
	return root;
}

const UrlOverlayContext = createContext(false);

/** Wrap an overlay only when its open pushes a history entry. The mark does
 *  not reach the overlays inside the content of that overlay. */
export function UrlOverlay({ children }: { children: ReactNode }) {
	return (
		<UrlOverlayContext.Provider value>{children}</UrlOverlayContext.Provider>
	);
}

interface OpenChangeDetails {
	readonly isCanceled: boolean;
}

interface OverlayActions {
	close: () => void;
	unmount: () => void;
}

interface OverlayOpenProps<Details extends OpenChangeDetails> {
	open?: boolean;
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean, details: Details) => void;
	actionsRef?: RefObject<OverlayActions | null>;
}

/**
 * The open state of an overlay root, for `OverlayOpenProvider`. The root
 * spreads `rootProps` on Base UI, so it stays uncontrolled unless the
 * caller controls it. Base UI calls `onOpenChange` before each change, so
 * the copy follows every change that is not canceled.
 */
export function useOverlayOpen<Details extends OpenChangeDetails>({
	open,
	defaultOpen = false,
	onOpenChange,
	actionsRef,
}: OverlayOpenProps<Details>): OverlayRoot & {
	rootProps: {
		actionsRef: RefObject<OverlayActions | null>;
		open: boolean | undefined;
		defaultOpen: boolean;
		onOpenChange: (open: boolean, details: Details) => void;
	};
} {
	const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
	const ownActionsRef = useRef<OverlayActions>(null);
	const actions = actionsRef ?? ownActionsRef;
	const isUrlOverlay = useContext(UrlOverlayContext);
	return {
		open: open ?? uncontrolledOpen,
		closeOnBack: isUrlOverlay ? null : () => actions.current?.close(),
		rootProps: {
			actionsRef: actions,
			open,
			defaultOpen,
			onOpenChange: (next, details) => {
				onOpenChange?.(next, details);
				if (!details.isCanceled) setUncontrolledOpen(next);
			},
		},
	};
}

export function OverlayOpenProvider({
	open,
	closeOnBack,
	children,
}: OverlayRoot & { children: ReactNode }) {
	const root = useMemo(() => ({ open, closeOnBack }), [open, closeOnBack]);
	return (
		<OverlayRootContext.Provider value={root}>
			<UrlOverlayContext.Provider value={false}>
				{children}
			</UrlOverlayContext.Provider>
		</OverlayRootContext.Provider>
	);
}

function useOpenLayer<Kind extends OverlayKind>(
	kind: Kind,
	{ open, closeOnBack }: OverlayRoot,
): OverlayLayer & { readonly kind: Kind } {
	const parent = useContext(OverlayLayerContext);
	const [layer] = useState(() => ({ kind, parent, closeOnBack }));
	// A layout effect, because `Suspense` that hides an overlay takes it off the stack.
	// oxlint-disable-next-line effects/no-direct-effect -- the overlay stack lives outside React, and `push` relies on the effect order.
	useLayoutEffect(() => {
		if (!open) return;
		overlayStack.setState((s) => ({ layers: push(s.layers, layer) }));
		return () => {
			overlayStack.setState((s) => ({
				layers: s.layers.filter((other) => other !== layer),
			}));
		};
	}, [layer, open]);
	return layer;
}

/** Mount it in the content of a menu, a popover, or a select. */
export function OverlayLayerProvider({
	kind,
	children,
}: {
	kind: PopupKind;
	children: ReactNode;
}) {
	const layer = useOpenLayer(kind, useOverlayRoot());
	return <OverlayLayerScope layer={layer}>{children}</OverlayLayerScope>;
}

/** Mount it in the content of a modal layer, with the layer of `useModalLayer`. */
export function OverlayLayerScope({
	layer,
	children,
}: {
	layer: OverlayLayer;
	children: ReactNode;
}) {
	return (
		<OverlayLayerContext.Provider value={layer}>
			{children}
		</OverlayLayerContext.Provider>
	);
}

const MODAL_KIND_SET: ReadonlySet<OverlayKind> = new Set(MODAL_KINDS);

type ModalOverlayLayer = OverlayLayer & { readonly kind: ModalKind };

function modalLayers(
	layers: ReadonlyArray<OverlayLayer>,
): ReadonlyArray<ModalOverlayLayer> {
	return layers.filter((layer): layer is ModalOverlayLayer =>
		MODAL_KIND_SET.has(layer.kind),
	);
}

/**
 * The live value while the root is open, else the last open value. A
 * closing layer leaves the stack at once, but it animates out with the
 * look it had.
 */
function useKeptWhileClosed<T>(open: boolean, live: T): T {
	const [kept, setKept] = useState(live);
	if (open && kept !== live) setKept(live);
	return open ? live : kept;
}

export interface ModalLayer {
	/** Give it to `OverlayLayerScope` around the content. */
	readonly layer: OverlayLayer;
	/** A modal layer is open below, so its scrim already dims the page. */
	readonly backdropProps: { readonly "data-stacked"?: true };
	/** The kind of the modal layer open just above. This popup dims under it. */
	readonly popupProps: { readonly "data-covered"?: ModalKind };
}

/**
 * One scrim dims the page, under the bottom modal layer. The
 * stack also orders modal layers that are in separate React trees. A
 * layer that is not on the stack yet goes on top.
 */
export function useModalLayer(kind: ModalKind): ModalLayer {
	const root = useOverlayRoot();
	const { open } = root;
	const layer = useOpenLayer(kind, root);
	const stacked = useKeptWhileClosed(
		open,
		useStore(overlayStack, ({ layers }) => {
			const modals = modalLayers(layers);
			const index = modals.indexOf(layer);
			return index === -1 ? modals.length > 0 : index > 0;
		}),
	);
	const covered = useKeptWhileClosed(
		open,
		useStore(overlayStack, ({ layers }) => {
			const modals = modalLayers(layers);
			const index = modals.indexOf(layer);
			if (index === -1) return undefined;
			return modals[index + 1]?.kind;
		}),
	);
	return {
		layer,
		backdropProps: stacked ? { "data-stacked": true } : {},
		popupProps: covered === undefined ? {} : { "data-covered": covered },
	};
}

/** The overlay that holds the caller, or `null` outside every overlay. */
export function useOverlayLayer(): OverlayLayer | null {
	return useContext(OverlayLayerContext);
}

/**
 * The overlay under the one that holds the caller. Outside every
 * overlay, or before its layer is on the stack, it is the top overlay.
 */
export function useOverlayBelow(): OverlayLayer | undefined {
	const own = useOverlayLayer();
	return useStore(overlayStack, ({ layers }) => {
		const index = own === null ? -1 : layers.indexOf(own);
		return index === -1 ? layers.at(-1) : layers[index - 1];
	});
}
