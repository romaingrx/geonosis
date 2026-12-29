import type { CommandRef, GlobalContext } from "@geonosis/ui/commands";
import type { IconLike } from "@geonosis/ui/icons";
import type { MessageDescriptor } from "@lingui/core";

export interface Destination {
	title: MessageDescriptor;
	icon: IconLike;
	command: CommandRef<GlobalContext>;
}
