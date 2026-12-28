import { useEffect, useEffectEvent } from "react";

/** Calls `callback` when the component unmounts. It reads the latest props. */
export function useUnmountEffect(callback: () => void): void {
	const onUnmount = useEffectEvent(callback);
	useEffect(() => () => onUnmount(), []);
}
