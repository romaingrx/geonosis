/**
 * Tests for ``SidebarProvider`` — the controlled /
 * uncontrolled contract. These live in ``@geonosis/ui`` (not the web app)
 * because the contract is a library promise: any consumer (web app,
 * future admin panel, docs site) depends on it.
 *
 * Pins:
 *
 *   - ``defaultOpen`` / ``defaultWidth`` seed uncontrolled state.
 *   - ``open`` / ``width`` props win over internal state.
 *   - ``setOpen`` / ``setWidth`` update uncontrolled state AND call
 *     the ``onOpenChange`` / ``onWidthChange`` props when provided.
 *   - Function-updater form works on ``setOpen`` (toggle pattern).
 *   - ``useSidebar()`` throws a readable error outside the provider.
 *
 * Mobile drawer (``openMobile``) and drag-in-progress
 * (``isDraggingRail``) are ephemeral and internal to the provider;
 * they're smoke-tested here to lock in the ``useState`` behaviour.
 */

import { SidebarProvider, useSidebar } from "@geonosis/ui/components/sidebar";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Wrapper = React.ComponentType<{ children: React.ReactNode }>;

function withProvider(
	props: React.ComponentProps<typeof SidebarProvider> = {},
): Wrapper {
	return function Provider({ children }) {
		return <SidebarProvider {...props}>{children}</SidebarProvider>;
	};
}

describe("SidebarProvider — uncontrolled", () => {
	it("defaults to open when no props are passed", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider(),
		});
		expect(result.current.open).toBe(true);
		expect(result.current.state).toBe("expanded");
	});

	it("honours defaultOpen=false", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider({ defaultOpen: false }),
		});
		expect(result.current.open).toBe(false);
		expect(result.current.state).toBe("collapsed");
	});

	it("honours defaultWidth", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider({ defaultWidth: "20rem" }),
		});
		expect(result.current.width).toBe("20rem");
	});

	it("setOpen updates internal state", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider(),
		});
		act(() => {
			result.current.setOpen(false);
		});
		expect(result.current.open).toBe(false);
	});

	it("setOpen supports the function-updater form", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider(),
		});
		act(() => {
			result.current.setOpen((prev) => !prev);
		});
		expect(result.current.open).toBe(false);
		act(() => {
			result.current.setOpen((prev) => !prev);
		});
		expect(result.current.open).toBe(true);
	});

	it("setWidth updates internal state", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider(),
		});
		act(() => {
			result.current.setWidth("18rem");
		});
		expect(result.current.width).toBe("18rem");
	});
});

describe("SidebarProvider — controlled", () => {
	it("open prop wins over internal state", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider({ open: false }),
		});
		expect(result.current.open).toBe(false);
	});

	it("onOpenChange fires with the next boolean", () => {
		const onOpenChange = vi.fn();
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider({ open: true, onOpenChange }),
		});
		act(() => {
			result.current.setOpen(false);
		});
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("controlled setOpen does NOT touch internal state (caller-driven)", () => {
		// The caller is expected to thread the value back via `open`.
		// Without that, `open` stays pinned at the prop value.
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider({ open: true, onOpenChange: () => {} }),
		});
		act(() => {
			result.current.setOpen(false);
		});
		expect(result.current.open).toBe(true);
	});

	it("function updater passes the current (controlled) value", () => {
		const onOpenChange = vi.fn();
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider({ open: true, onOpenChange }),
		});
		act(() => {
			result.current.setOpen((prev) => !prev);
		});
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("onWidthChange fires on setWidth", () => {
		const onWidthChange = vi.fn();
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider({ width: "16rem", onWidthChange }),
		});
		act(() => {
			result.current.setWidth("18rem");
		});
		expect(onWidthChange).toHaveBeenCalledWith("18rem");
	});

	it("supports mixed mode: controlled open + uncontrolled width", () => {
		const onOpenChange = vi.fn();
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider({
				open: false,
				onOpenChange,
				defaultWidth: "17rem",
			}),
		});
		expect(result.current.open).toBe(false);
		expect(result.current.width).toBe("17rem");
		act(() => {
			result.current.setWidth("19rem");
		});
		expect(result.current.width).toBe("19rem");
	});
});

describe("SidebarProvider — ephemeral state", () => {
	it("openMobile starts false and flips via setOpenMobile", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider(),
		});
		expect(result.current.openMobile).toBe(false);
		act(() => {
			result.current.setOpenMobile(true);
		});
		expect(result.current.openMobile).toBe(true);
	});

	it("isDraggingRail flips via setIsDraggingRail", () => {
		const { result } = renderHook(() => useSidebar(), {
			wrapper: withProvider(),
		});
		expect(result.current.isDraggingRail).toBe(false);
		act(() => {
			result.current.setIsDraggingRail(true);
		});
		expect(result.current.isDraggingRail).toBe(true);
	});
});

describe("useSidebar", () => {
	it("throws a readable error outside a SidebarProvider", () => {
		// Swallow React's error boundary noise for this expected throw.
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		expect(() => renderHook(() => useSidebar())).toThrow(
			/must be used within a SidebarProvider/,
		);
		spy.mockRestore();
	});
});
