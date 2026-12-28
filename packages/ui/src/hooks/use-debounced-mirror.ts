import { useRef, useState } from "react";
import { useUnmountEffect } from "./use-unmount-effect";
import { useValueChange } from "./use-value-change";

export interface UseDebouncedMirrorArgs<T> {
	/**
	 * The externally-controlled "true" value. Changes propagate into
	 * the local display state on the next render (URL updates, form
	 * resets, programmatic writes) — but our own debounced commits
	 * echoing back do not resync, which would clobber in-flight typing.
	 */
	source: T;
	/** Called with the committed value — either debounced or flushed. */
	onChange: (value: T) => void;
	/**
	 * Debounce window in milliseconds. `0` (or negative) commits on
	 * every `set`, matching a plain controlled component.
	 */
	delay: number;
}

export interface DebouncedMirror<T> {
	/** The immediate display value (echoes keystrokes without lag). */
	value: T;
	/** Update display + schedule a debounced commit. */
	set: (next: T) => void;
	/** Update display + commit immediately (e.g. clear button, submit). */
	flush: (next: T) => void;
}

/**
 * Two-way mirror of an externally-controlled value with a debounced
 * outgoing path. Designed for inputs where:
 *
 *   - The user types → display should echo immediately.
 *   - The dispatched value is noisy (hits network, updates URL, etc.)
 *     → debounce to avoid flooding.
 *   - External writes (URL back-navigation, reset) must sync back in.
 *   - Some actions (clear button, submit) must bypass the debounce.
 *
 * Echo detection works via a state that tracks the last value we *sent
 * outward* — updated immediately on `set`/`flush`, not just on commit.
 * When a source change matches that state, it's our own round-trip and
 * display stays as-is. When it doesn't, the source is an external
 * write and display resyncs. ``Object.is`` handles ``NaN`` and ``-0``
 * edge cases that plain ``!==`` would mis-classify.
 *
 * **NOTE:** ``source`` must be a primitive (``string``, ``number``,
 * ``boolean``, ``null``, or ``undefined``). Objects and arrays produce
 * a fresh reference on every render, which fails the ``Object.is``
 * check — an external write would appear on every render, and the
 * render would loop. For composite state, serialize a
 * primitive key upstream (e.g. ``JSON.stringify``) and pass that in.
 */
export function useDebouncedMirror<T>({
	source,
	onChange,
	delay,
}: UseDebouncedMirrorArgs<T>): DebouncedMirror<T> {
	const [value, setDisplay] = useState<T>(source);
	const [lastOutgoing, setLastOutgoing] = useState<T>(source);
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	useValueChange(source, (next) => {
		if (Object.is(next, lastOutgoing)) return;
		setDisplay(next);
		setLastOutgoing(next);
	});

	useUnmountEffect(() => {
		if (timerRef.current) clearTimeout(timerRef.current);
	});

	const set = (next: T) => {
		setDisplay(next);
		setLastOutgoing(next);
		if (timerRef.current) clearTimeout(timerRef.current);
		if (delay <= 0) {
			onChange(next);
			return;
		}
		timerRef.current = setTimeout(() => onChange(next), delay);
	};

	const flush = (next: T) => {
		if (timerRef.current) {
			clearTimeout(timerRef.current);
			timerRef.current = null;
		}
		setDisplay(next);
		setLastOutgoing(next);
		onChange(next);
	};

	return { value, set, flush };
}
