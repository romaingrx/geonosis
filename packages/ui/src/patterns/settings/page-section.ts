import type { MessageDescriptor } from "@lingui/core";

/** A section of a page that a link can open: `#id` scrolls to it. */
export interface PageSection {
	readonly id: string;
	readonly title: MessageDescriptor;
	/** Other words that find the section in a search, besides its title. */
	readonly keywords?: ReadonlyArray<MessageDescriptor>;
}
