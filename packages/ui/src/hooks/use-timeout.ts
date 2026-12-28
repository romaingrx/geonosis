import { useEffect, useEffectEvent } from "react";

/**
 * Calls `callback` once, `delay` ms after `delay` becomes a number. A new
 * delay starts the wait again, and a `null` delay cancels it.
 */
export function useTimeout(callback: () => void, delay: number | null): void {
	const fire = useEffectEvent(callback);
	useEffect(() => {
		if (delay === null) return;
		const id = setTimeout(() => fire(), delay);
		return () => clearTimeout(id);
	}, [delay]);
}
