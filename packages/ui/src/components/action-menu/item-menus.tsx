import { useRender } from "@base-ui/react/use-render";
import {
	createContext,
	type ReactElement,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import {
	ActionMenu,
	ActionMenuContent,
	ActionMenuHandle,
	ActionMenuTrigger,
	type ActionMenuTriggerProps,
	hasMenuItems,
} from "./action-menu";
import type { ActionMenuContentProps } from "./action-menu-props";

export type ItemMenuHandle = ActionMenuHandle<string>;

const ItemMenuContext = createContext<ItemMenuHandle | null>(null);

/** The handle of a second `<ItemMenus>` in one list. */
export function useItemMenuHandle(): ItemMenuHandle {
	const [handle] = useState(() => new ActionMenuHandle<string>());
	return handle;
}

interface ItemContextMenu {
	/** The container that opens the context menu on a right-click. A
	 *  phone renders it without the menu. The open menus put focus-guard
	 *  `<span>`s beside it, so its parent must accept a `<span>`: use a
	 *  `<table>`, not a `<tbody>`. It has no children of its own. */
	trigger: ReactElement;
	/** The attribute that holds the item id, on the item element or an
	 *  ancestor of the click target inside the container. */
	idAttribute: `data-${string}`;
}

export interface ItemMenusProps<TItem> {
	items: ReadonlyArray<TItem>;
	getId: (item: TItem) => string;
	/** The menu items of one item. The open menu calls it for its item,
	 *  and a right-click calls it to cancel an item without actions. */
	actions: (item: TItem) => ReactNode;
	/** The heading of the phone sheet, e.g. the name of the item. */
	title: (item: TItem) => string;
	/** Omit when the list has no context menu. */
	contextMenu?: ItemContextMenu;
	align?: ActionMenuContentProps["align"];
	/** For a second menu in the list. Its triggers must pass the same
	 *  handle: this `<ItemMenus>` does not give it to nested triggers. */
	handle?: ItemMenuHandle;
	/** The list. Its `<ItemMenuTrigger>`s open the dropdown. */
	children: ReactNode;
}

/**
 * One dropdown and one context menu for all the items of a list. Each
 * menu renders the actions of the item that opened it, and closes when
 * that item leaves the list.
 */
export function ItemMenus<TItem>({
	items,
	getId,
	actions,
	title,
	contextMenu,
	align = "end",
	handle,
	children,
}: ItemMenusProps<TItem>) {
	const ownHandle = useItemMenuHandle();
	const isMobile = useIsMobile();
	const menuHandle = handle ?? ownHandle;
	const itemOf = (id: string | undefined) =>
		id === undefined ? undefined : items.find((item) => getId(item) === id);

	let list: ReactNode = children;
	if (contextMenu && isMobile) {
		list = <PlainList render={contextMenu.trigger}>{children}</PlainList>;
	} else if (contextMenu) {
		list = (
			<ContextItemMenu
				contextMenu={contextMenu}
				itemOf={itemOf}
				actions={actions}
				getId={getId}
			>
				{children}
			</ContextItemMenu>
		);
	}

	const menus = (
		<>
			{list}
			<ActionMenu<string> handle={menuHandle}>
				{({ payload: id }) =>
					id !== undefined && (
						<DropdownItemMenuContent
							key={id}
							item={itemOf(id)}
							actions={actions}
							title={title}
							handle={menuHandle}
							align={align}
						/>
					)
				}
			</ActionMenu>
		</>
	);
	if (handle) return menus;
	return (
		<ItemMenuContext.Provider value={ownHandle}>
			{menus}
		</ItemMenuContext.Provider>
	);
}

/** The container of a list without a context menu. */
function PlainList({
	render,
	children,
}: {
	render: ReactElement;
	children: ReactNode;
}) {
	return useRender({ render, props: { children } });
}

function ContextItemMenu<TItem>({
	contextMenu,
	itemOf,
	actions,
	getId,
	children,
}: {
	contextMenu: ItemContextMenu;
	itemOf: (id: string | undefined) => TItem | undefined;
	actions: (item: TItem) => ReactNode;
	getId: (item: TItem) => string;
	children: ReactNode;
}) {
	const [menu, setMenu] = useState<{ id: string; open: boolean }>();
	const item = itemOf(menu?.id);
	return (
		<ActionMenu
			variant="context"
			open={menu?.open === true && item !== undefined}
			onOpenChange={(next, details) => {
				if (!next) {
					setMenu((current) => current && { ...current, open: false });
					return;
				}
				const target = itemOf(
					idAt(details.event.target, contextMenu.idAttribute),
				);
				if (!target || !hasMenuItems(actions(target))) {
					details.cancel();
					return;
				}
				setMenu({ id: getId(target), open: true });
			}}
		>
			<ActionMenuTrigger render={contextMenu.trigger}>
				{children}
			</ActionMenuTrigger>
			<ActionMenuContent key={menu?.id}>
				{item !== undefined && actions(item)}
			</ActionMenuContent>
		</ActionMenu>
	);
}

function idAt(
	target: EventTarget | null,
	attribute: `data-${string}`,
): string | undefined {
	if (!(target instanceof Element)) return undefined;
	return target.closest(`[${attribute}]`)?.getAttribute(attribute) ?? undefined;
}

function DropdownItemMenuContent<TItem>({
	item,
	actions,
	title,
	handle,
	align,
}: {
	item: TItem | undefined;
	actions: (item: TItem) => ReactNode;
	title: (item: TItem) => string;
	handle: ItemMenuHandle;
	align: ActionMenuContentProps["align"];
}) {
	// oxlint-disable-next-line effects/no-direct-effect -- the Base UI handle holds the open state outside React.
	useEffect(() => {
		if (item === undefined) handle.close();
	}, [item, handle]);
	return (
		<ActionMenuContent
			align={align}
			title={item === undefined ? undefined : title(item)}
		>
			{item !== undefined && actions(item)}
		</ActionMenuContent>
	);
}

export type ItemMenuTriggerProps = Omit<
	ActionMenuTriggerProps<string>,
	"handle" | "payload"
> & {
	/** The id of the item whose actions the dropdown shows. */
	id: string;
	/** The handle of a second `<ItemMenus>`. Omit for the nearest one. */
	handle?: ItemMenuHandle;
};

/** Opens the dropdown of an `<ItemMenus>` for one item. */
export function ItemMenuTrigger({
	id,
	handle,
	...props
}: ItemMenuTriggerProps) {
	const nearest = useContext(ItemMenuContext);
	const menuHandle = handle ?? nearest;
	if (!menuHandle) {
		throw new Error(
			"ItemMenuTrigger must be inside <ItemMenus> or have its handle.",
		);
	}
	return (
		<ActionMenuTrigger<string> {...props} handle={menuHandle} payload={id} />
	);
}
