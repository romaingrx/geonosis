import {
	createContext,
	type ReactNode,
	use,
	useSyncExternalStore,
} from "react";

const NOW_REFRESH_MS = 30_000;

/**
 * One clock for the whole page: a list of 50 due dates runs one interval,
 * not 50. The interval runs while a component reads the clock. The last
 * reader drops the instant, so the next reader starts from the current
 * time. The first reader starts the clock again too: a render that never
 * commits reads the clock without a reader, and can leave an old instant.
 */
let current: Date | undefined;
let timer: number | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	if (timer === undefined) {
		current = new Date();
		timer = window.setInterval(tick, NOW_REFRESH_MS);
	}
	return () => {
		listeners.delete(listener);
		if (listeners.size > 0) return;
		window.clearInterval(timer);
		timer = undefined;
		current = undefined;
	};
}

function tick(): void {
	current = new Date();
	for (const listener of listeners) listener();
}

function getSnapshot(): Date {
	current ??= new Date();
	return current;
}

const FixedNowContext = createContext<Date | undefined>(undefined);

/** Stops the clock of its subtree at `now`, for a test or a fixture page. */
export function FixedNow({
	now,
	children,
}: {
	now: Date;
	children: ReactNode;
}) {
	return <FixedNowContext value={now}>{children}</FixedNowContext>;
}

function noSubscription(): () => void {
	return () => {};
}

/** The current instant, from the clock that every reader shares. */
export function useNow(): Date {
	const fixed = use(FixedNowContext);
	return useSyncExternalStore(
		fixed === undefined ? subscribe : noSubscription,
		fixed === undefined ? getSnapshot : () => fixed,
	);
}

/**
 * A value that the clock gives, such as the whole days since an instant.
 * The reader renders again only when the value changes, not on each tick.
 */
export function useNowValue<T extends string | number | boolean | null>(
	read: (now: Date) => T,
): T {
	const fixed = use(FixedNowContext);
	return useSyncExternalStore(
		fixed === undefined ? subscribe : noSubscription,
		() => read(fixed ?? getSnapshot()),
	);
}
