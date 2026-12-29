import { CopyChip } from "@geonosis/ui/components/copy-chip";
import { toast } from "@geonosis/ui/lib/toast";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@geonosis/ui/lib/toast", () => ({
	toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe("CopyChip", () => {
	it("copies the value when the visible label differs", async () => {
		const user = userEvent.setup();
		render(<CopyChip value="issue_6fd211" label="GEO-002026" />);

		expect(screen.getByRole("code")).toHaveTextContent("GEO-002026");
		await user.click(screen.getByRole("button", { name: "Copy GEO-002026" }));

		expect(await navigator.clipboard.readText()).toBe("issue_6fd211");
		expect(toast.success).toHaveBeenCalledWith("Copied.", {
			id: "clipboard-copy",
		});
	});

	it("supports keyboard copying and retains focus", async () => {
		const user = userEvent.setup();
		render(<CopyChip value="GEO-002026" size="block" />);
		const button = screen.getByRole("button", { name: "Copy GEO-002026" });

		await user.tab();
		expect(button).toHaveFocus();
		await user.keyboard("{Enter}");

		expect(await navigator.clipboard.readText()).toBe("GEO-002026");
		expect(button).toHaveFocus();
		expect(button).toHaveAttribute("data-size", "block");
	});

	it("clears copied feedback after the confirmation interval", async () => {
		userEvent.setup();
		vi.useFakeTimers();
		render(<CopyChip value="GEO-002026" successMessage="Reference copied." />);
		const button = screen.getByRole("button", { name: "Copy GEO-002026" });

		await act(() => {
			fireEvent.click(button);
			// A returned promise keeps the act scope open while the copy settles.
			return Promise.resolve();
		});
		expect(button).toHaveAttribute("data-copied", "true");
		expect(toast.success).toHaveBeenCalledWith("Reference copied.", {
			id: "clipboard-copy",
		});

		act(() => {
			vi.advanceTimersByTime(1200);
		});

		expect(button).not.toHaveAttribute("data-copied");
	});

	it("runs a caller's onClick and still copies", async () => {
		const user = userEvent.setup();
		const onClick = vi.fn();
		render(<CopyChip value="GEO-002026" onClick={onClick} />);

		await user.click(screen.getByRole("button", { name: "Copy GEO-002026" }));

		expect(onClick).toHaveBeenCalledOnce();
		expect(await navigator.clipboard.readText()).toBe("GEO-002026");
	});

	it("reports clipboard failure without showing copied feedback", async () => {
		const user = userEvent.setup();
		vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
			new Error("Clipboard access denied"),
		);
		render(<CopyChip value="GEO-002026" />);
		const button = screen.getByRole("button", { name: "Copy GEO-002026" });

		await user.click(button);

		expect(toast.error).toHaveBeenCalledWith("Could not copy to clipboard.", {
			id: "clipboard-copy",
		});
		expect(toast.success).not.toHaveBeenCalled();
		expect(button).not.toHaveAttribute("data-copied");
	});
});
