import { useEffect, useEffectEvent } from "react";

interface ListenerOptions {
	capture?: boolean;
}

/**
 * Listens to `type` on `target` while the component is mounted. A `null`
 * target removes the listener. The listener reads the latest props, so a new
 * listener function does not subscribe again.
 */
export function useEventListener<K extends keyof WindowEventMap>(
	target: Window | null,
	type: K,
	listener: (event: WindowEventMap[K]) => void,
	options?: ListenerOptions,
): void;
export function useEventListener<K extends keyof DocumentEventMap>(
	target: Document | null,
	type: K,
	listener: (event: DocumentEventMap[K]) => void,
	options?: ListenerOptions,
): void;
export function useEventListener(
	target: EventTarget | null,
	type: string,
	listener: (event: Event) => void,
	options?: ListenerOptions,
): void {
	const onEvent = useEffectEvent(listener);
	const capture = options?.capture ?? false;
	useEffect(() => {
		if (target === null) return;
		const handle = (event: Event) => onEvent(event);
		target.addEventListener(type, handle, capture);
		return () => target.removeEventListener(type, handle, capture);
	}, [target, type, capture]);
}
