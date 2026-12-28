/**
 * Tests for `useDebouncedMirror`.
 *
 * The hook owns two invariants that are invisible without coverage:
 *
 *   1. **Echo vs external write** — the debounced outgoing dispatch
 *      eventually round-trips back as a source update. When source
 *      matches the value we just dispatched, display must not resync
 *      (otherwise in-flight typing gets clobbered). When source
 *      differs, display must resync (the parent is telling us to
 *      reset).
 *   2. **Flush bypasses the timer** — ``flush()`` fires immediately,
 *      ignoring any pending debounce.
 *
 * Uses real timers with a tiny debounce so the semantics match
 * production. ``userEvent`` + ``vi.useFakeTimers`` interacts poorly,
 * so we drive the hook directly via a ref on ``<Probe>``.
 */

import {
	type DebouncedMirror,
	useDebouncedMirror,
} from "@geonosis/ui/hooks/use-debounced-mirror";
import { act, render, screen } from "@testing-library/react";
import { type Ref, useImperativeHandle, useState } from "react";
import { describe, expect, it, vi } from "vitest";

interface ProbeProps {
	onChange: (next: string) => void;
	delay: number;
	initial?: string;
	/** Whether ``onChange`` should echo the committed value back as new source. */
	echo?: boolean;
	handleRef: Ref<DebouncedMirror<string>>;
}

function Probe({
	onChange,
	delay,
	initial = "",
	echo = true,
	handleRef,
}: ProbeProps) {
	const [source, setSource] = useState(initial);
	const mirror = useDebouncedMirror({
		source,
		onChange: (next) => {
			onChange(next);
			if (echo) setSource(next);
		},
		delay,
	});
	useImperativeHandle(handleRef, () => mirror, [mirror]);
	return (
		<>
			<span data-testid="display">{mirror.value}</span>
			<button type="button" data-testid="reset" onClick={() => setSource("")}>
				reset
			</button>
		</>
	);
}

async function waitMs(ms: number): Promise<void> {
	await new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}

describe("useDebouncedMirror", () => {
	it("debounces onChange and echoes every set() into display immediately", async () => {
		const onChange = vi.fn();
		const ref: { current: DebouncedMirror<string> | null } = { current: null };
		render(
			<Probe
				onChange={onChange}
				delay={20}
				handleRef={(v) => {
					ref.current = v;
				}}
			/>,
		);

		act(() => ref.current?.set("a"));
		expect(screen.getByTestId("display").textContent).toBe("a");
		act(() => ref.current?.set("ab"));
		expect(screen.getByTestId("display").textContent).toBe("ab");
		expect(onChange).not.toHaveBeenCalled();

		await act(() => waitMs(40));
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith("ab");
	});

	it("flush() commits immediately and clears the pending timer", async () => {
		const onChange = vi.fn();
		const ref: { current: DebouncedMirror<string> | null } = { current: null };
		render(
			<Probe
				onChange={onChange}
				delay={100}
				handleRef={(v) => {
					ref.current = v;
				}}
			/>,
		);

		act(() => ref.current?.set("ab"));
		act(() => ref.current?.flush("foo"));
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith("foo");
		expect(screen.getByTestId("display").textContent).toBe("foo");

		await act(() => waitMs(150));
		expect(onChange).toHaveBeenCalledTimes(1);
	});

	it("external reset resyncs the display (different source value)", () => {
		const onChange = vi.fn();
		const ref: { current: DebouncedMirror<string> | null } = { current: null };
		render(
			<Probe
				onChange={onChange}
				delay={20}
				initial="abc"
				echo={false}
				handleRef={(v) => {
					ref.current = v;
				}}
			/>,
		);

		act(() => ref.current?.set("abcd"));
		expect(screen.getByTestId("display").textContent).toBe("abcd");
		// Parent resets source → display must follow, discarding in-flight typing.
		act(() => {
			screen.getByTestId("reset").click();
		});
		expect(screen.getByTestId("display").textContent).toBe("");
	});

	it("does not clobber in-flight typing when our own commit echoes back", async () => {
		const onChange = vi.fn();
		const ref: { current: DebouncedMirror<string> | null } = { current: null };
		render(
			<Probe
				onChange={onChange}
				delay={10}
				handleRef={(v) => {
					ref.current = v;
				}}
			/>,
		);

		act(() => ref.current?.set("a"));
		await act(() => waitMs(30));
		expect(onChange).toHaveBeenLastCalledWith("a");

		// Keep typing after the echo — "ab" must remain in display even
		// though source just became "a".
		act(() => ref.current?.set("ab"));
		expect(screen.getByTestId("display").textContent).toBe("ab");
	});
});
