/**
 * Tests for ``ThemeProvider`` — the controlled /
 * uncontrolled contract and the ``useTheme`` / ``ThemeContext``
 * boundary. Pinned here so any consumer can rely on the same shape.
 */

import { ThemeProvider, useTheme } from "@geonosis/ui/components/theme";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Wrapper = React.ComponentType<{ children: React.ReactNode }>;

function withProvider(
	props: Omit<React.ComponentProps<typeof ThemeProvider>, "children"> = {},
): Wrapper {
	return function Provider({ children }) {
		return <ThemeProvider {...props}>{children}</ThemeProvider>;
	};
}

// ThemeProvider's effect writes `light` / `dark` to
// `document.documentElement.classList`. Reset between tests so no
// leak carries across.
beforeEach(() => {
	document.documentElement.classList.remove("light", "dark");
});

afterEach(() => {
	document.documentElement.classList.remove("light", "dark");
});

describe("ThemeProvider — uncontrolled", () => {
	it("defaults to 'system'", () => {
		const { result } = renderHook(() => useTheme(), {
			wrapper: withProvider(),
		});
		expect(result.current.theme).toBe("system");
	});

	it("honours defaultTheme", () => {
		const { result } = renderHook(() => useTheme(), {
			wrapper: withProvider({ defaultTheme: "dark" }),
		});
		expect(result.current.theme).toBe("dark");
		expect(document.documentElement.classList.contains("dark")).toBe(true);
	});

	it("setTheme updates internal state and the document class", () => {
		const { result } = renderHook(() => useTheme(), {
			wrapper: withProvider({ defaultTheme: "light" }),
		});
		act(() => {
			result.current.setTheme("dark");
		});
		expect(result.current.theme).toBe("dark");
		expect(document.documentElement.classList.contains("dark")).toBe(true);
		expect(document.documentElement.classList.contains("light")).toBe(false);
	});
});

describe("ThemeProvider — controlled", () => {
	it("theme prop wins over internal state", () => {
		const { result } = renderHook(() => useTheme(), {
			wrapper: withProvider({ theme: "dark" }),
		});
		expect(result.current.theme).toBe("dark");
	});

	it("onThemeChange fires with the next value", () => {
		const onThemeChange = vi.fn();
		const { result } = renderHook(() => useTheme(), {
			wrapper: withProvider({ theme: "light", onThemeChange }),
		});
		act(() => {
			result.current.setTheme("dark");
		});
		expect(onThemeChange).toHaveBeenCalledWith("dark");
	});

	it("controlled setTheme does NOT mutate internal state", () => {
		const { result } = renderHook(() => useTheme(), {
			wrapper: withProvider({ theme: "light", onThemeChange: () => {} }),
		});
		act(() => {
			result.current.setTheme("dark");
		});
		// Prop was "light" and the caller never threaded the new value back.
		expect(result.current.theme).toBe("light");
	});
});

describe("useTheme", () => {
	it("throws a readable error outside a ThemeProvider", () => {
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		expect(() => renderHook(() => useTheme())).toThrow(
			/must be used within a ThemeProvider/,
		);
		spy.mockRestore();
	});
});
