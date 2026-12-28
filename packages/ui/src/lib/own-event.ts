import type { SyntheticEvent } from "react";

/**
 * True when the target of `event` is inside the element of the handler.
 * React bubbles the events of a portal, such as an open menu, through the
 * components that render the portal, so an ancestor also sees them.
 */
export function isOwnEvent<E extends SyntheticEvent>(
	event: E,
): event is E & { target: Element } {
	return (
		event.target instanceof Element &&
		event.currentTarget.contains(event.target)
	);
}
