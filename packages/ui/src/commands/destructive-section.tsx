import { ActionMenuSeparator } from "../components/action-menu";
import { SpecMenuItems, type SpecMenuItemsProps } from "./spec-menu-items";

/** The last section of a record menu. A disabled spec stays out. */
export function DestructiveSection({ specs, shortcuts }: SpecMenuItemsProps) {
	return (
		<>
			<ActionMenuSeparator />
			<SpecMenuItems specs={specs} shortcuts={shortcuts} />
		</>
	);
}
