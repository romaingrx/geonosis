import { useState } from "react";

/**
 * Calls `onChange` during render when `value` is not the value of the
 * previous render. `onChange` may set only the state of this component: React
 * then renders again before it paints, so no stale frame shows. Pass a
 * primitive. A new object on each render is a change on each render, and the
 * render loops.
 */
export function useValueChange<T>(
	value: T,
	onChange: (value: T) => void,
): void {
	const [previous, setPrevious] = useState(value);
	if (!Object.is(value, previous)) {
		setPrevious(value);
		onChange(value);
	}
}
