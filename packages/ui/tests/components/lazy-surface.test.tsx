import { lazySurface } from "@geonosis/ui/components/lazy-surface";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

function Panel({ open }: { open: boolean }) {
	return <p>{open ? "open" : "closed"}</p>;
}

function setup(open: boolean) {
	const load = vi.fn(() => Promise.resolve(Panel));
	const Surface = lazySurface(load);
	const view = render(<Surface open={open} />);
	const rerender = (next: boolean) => view.rerender(<Surface open={next} />);
	return { load, rerender };
}

describe("lazySurface", () => {
	it("mounts closed when the browser is idle, so the first open animates", async () => {
		const { load } = setup(false);
		expect(load).not.toHaveBeenCalled();
		expect(await screen.findByText("closed")).toBeTruthy();
	});

	it("mounts at once on an open before idle", async () => {
		setup(true);
		expect(await screen.findByText("open")).toBeTruthy();
	});

	it("stays mounted after it closes", async () => {
		const { rerender } = setup(true);
		await screen.findByText("open");
		rerender(false);
		expect(screen.getByText("closed")).toBeTruthy();
	});
});
