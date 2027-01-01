import type { CommandRef, GlobalContext } from "@geonosis/ui/commands";
import type { IconLike } from "@geonosis/ui/icons";
import type { MessageDescriptor } from "@lingui/core";
import type { ComponentType } from "react";

export interface Destination {
	title: MessageDescriptor;
	icon: IconLike;
	command: CommandRef<GlobalContext>;
	/** What the sidebar shows after the title, such as a count. */
	badge?: ComponentType;
}
