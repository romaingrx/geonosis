import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useUnmountEffect } from "../../hooks/use-unmount-effect";

/** Where the last change of an autosaved value is. */
export type AutosaveStatus = "saved" | "unsaved" | "saving" | "failed";

export interface UseAutosaveArgs<T> {
	/** The value to keep saved. The first value counts as saved. */
	value: T;
	/** Saves `value`. Resolves when the server keeps it. */
	save: (value: T) => Promise<void>;
	/** The time after the last change before the save starts, in ms. */
	delay: number;
	/** False holds the changes back, as while a required field is empty.
	 *  Only a flush saves them. */
	enabled?: boolean;
	/** The time before a failed value is saved again, in ms, or null to wait for
	 *  a change or a flush. `failures` counts from 1. Without it, none is. */
	retryDelay?: (failures: number, error: unknown) => number | null;
}

/** The status, and the error of the save when it failed. */
export type AutosaveState =
	| { status: Exclude<AutosaveStatus, "failed"> }
	| { status: "failed"; error: unknown };

export type Autosave = AutosaveState & {
	/** Saves the last change now, after the save in progress. Rejects when
	 *  a save fails. */
	flush: () => Promise<void>;
	/** Stops the saves of the current value, and resolves when the save in
	 *  progress ends. Its failure does not count. The next change saves
	 *  again. */
	cancel: () => Promise<void>;
};

interface Failure<T> {
	value: T;
	error: unknown;
	/** How often the value failed. */
	failures: number;
}

/**
 * Saves `value` `delay` ms after its last change, one save at a time. A
 * change during a save starts the next save when the save ends. A failed
 * value is saved again when `retryDelay` says so, when it changes or when a flush
 * asks for it. A change
 * that still waits saves at once on unmount; call `cancel` first to drop it.
 * Values compare by identity, so pass an immutable value.
 */
export function useAutosave<T>({
	value,
	save,
	delay,
	enabled = true,
	retryDelay,
}: UseAutosaveArgs<T>): Autosave {
	const [saved, setSaved] = useState(value);
	// The last value that a save tried, that a cancel stopped, or that the
	// save loop stopped at. The timer does not try it again.
	const [handled, setHandled] = useState(value);
	const [saving, setSaving] = useState(false);
	const [failure, setFailure] = useState<Failure<T> | null>(null);
	const lastSaved = useRef(value);
	const cancelled = useRef<{ value: T } | null>(null);
	const attempted = useRef(value);
	const running = useRef<Promise<void> | null>(null);
	/** The value that a flush asks to save, until a save takes it or a newer one. */
	const flushed = useRef<{ value: T } | null>(null);
	const latest = useRef({ value, save, enabled });
	// oxlint-disable-next-line effects/no-direct-effect -- a click calls flush and cancel, and an Effect Event is for effects only, so a ref holds the committed props.
	useLayoutEffect(() => {
		latest.current = { value, save, enabled };
		// The next change ends a cancel, so the cancelled value can save again.
		if (cancelled.current && !Object.is(value, cancelled.current.value)) {
			cancelled.current = null;
			setHandled(lastSaved.current);
		}
	}, [value, save, enabled]);

	const run = useCallback(async () => {
		/** The value to keep saved now. A held change leaves the saved one. */
		function takeNext(): T {
			const asked = flushed.current;
			flushed.current = null;
			if (latest.current.enabled) return latest.current.value;
			return asked === null ? lastSaved.current : asked.value;
		}
		async function saveUntilCurrent() {
			let next = takeNext();
			while (
				!Object.is(next, lastSaved.current) &&
				!Object.is(next, cancelled.current?.value)
			) {
				const pendingValue = next;
				attempted.current = pendingValue;
				setHandled(pendingValue);
				// oxlint-disable-next-line no-await-in-loop -- each save must finish before the next value saves, in order.
				await latest.current.save(pendingValue).catch((error: unknown) => {
					setFailure((last) => ({
						value: pendingValue,
						error,
						failures:
							last !== null && Object.is(last.value, pendingValue)
								? last.failures + 1
								: 1,
					}));
					throw error;
				});
				lastSaved.current = pendingValue;
				setSaved(pendingValue);
				next = takeNext();
			}
			setHandled(next);
		}
		setSaving(true);
		await saveUntilCurrent().finally(() => setSaving(false));
		setFailure(null);
	}, []);

	const start = useCallback(() => {
		// oxlint-disable-next-line typescript/prefer-nullish-coalescing -- the React Compiler cannot compile ??= on a member.
		if (running.current === null) {
			running.current = run().finally(() => {
				running.current = null;
			});
		}
		return running.current;
	}, [run]);

	const flush = useCallback(() => {
		flushed.current = { value: latest.current.value };
		return start();
	}, [start]);

	const cancel = useCallback(async () => {
		const stopped = latest.current.value;
		cancelled.current = { value: stopped };
		flushed.current = null;
		setHandled(stopped);
		await running.current?.catch(() => undefined);
		setFailure(null);
	}, []);

	const pending = enabled && !saving && !Object.is(value, handled);
	const failed =
		failure !== null && Object.is(failure.value, value) ? failure : null;
	const again =
		enabled && !saving && failed !== null
			? (retryDelay?.(failed.failures, failed.error) ?? null)
			: null;
	const wait = pending ? delay : again;
	// oxlint-disable-next-line effects/no-direct-effect -- the server keeps the value, outside React.
	useEffect(() => {
		if (wait === null) return;
		const id = setTimeout(() => {
			// The status reports the failure.
			start().catch(() => undefined);
		}, wait);
		return () => clearTimeout(id);
	}, [value, wait, failure, start]);
	useUnmountEffect(() => {
		const last = pending ? start() : running.current;
		last
			// No timer is left to save a change that came during the failed save.
			?.catch(() =>
				Object.is(latest.current.value, attempted.current)
					? undefined
					: start(),
			)
			// No component is left to show the failure.
			.catch(() => undefined);
	});

	if (saving) return { status: "saving", flush, cancel };
	if (failed !== null) {
		return { status: "failed", error: failed.error, flush, cancel };
	}
	return {
		status: Object.is(value, saved) ? "saved" : "unsaved",
		flush,
		cancel,
	};
}
