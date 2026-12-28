import { type EffectCallback, useEffect, useEffectEvent } from "react";

/**
 * Runs an effect exactly once on mount, with optional cleanup on unmount.
 */
export function useMountEffect(effect: EffectCallback) {
	const onMount = useEffectEvent(effect);
	useEffect(() => onMount(), []);
}
