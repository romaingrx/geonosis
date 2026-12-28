import { useEffect, useEffectEvent } from "react";

/** Calls `callback` every `delay` ms. A `null` delay stops the interval. */
export function useInterval(callback: () => void, delay: number | null): void {
	const tick = useEffectEvent(callback);
	useEffect(() => {
		if (delay === null) return;
		const id = setInterval(() => tick(), delay);
		return () => clearInterval(id);
	}, [delay]);
}
