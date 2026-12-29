import {
	ActionMenu,
	ActionMenuContent,
	ActionMenuItem,
	ActionMenuLabel,
	ActionMenuSeparator,
	ActionMenuTrigger,
} from "@geonosis/ui/components/action-menu";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("ActionMenu emptiness", () => {
	it("renders the trigger when the content has at least one item", () => {
		render(
			<ActionMenu>
				<ActionMenuTrigger label="Run actions" />
				<ActionMenuContent>
					<ActionMenuItem>Delete</ActionMenuItem>
				</ActionMenuContent>
			</ActionMenu>,
		);
		expect(
			screen.getByRole("button", { name: "Run actions" }),
		).toBeInTheDocument();
	});

	it("hides the whole menu when every item is conditionally excluded", () => {
		const can: Record<"edit" | "delete", boolean> = {
			edit: false,
			delete: false,
		};
		render(
			<ActionMenu>
				<ActionMenuTrigger label="Run actions" />
				<ActionMenuContent>
					{can.edit && <ActionMenuItem>Edit</ActionMenuItem>}
					{can.delete && <ActionMenuItem>Delete</ActionMenuItem>}
				</ActionMenuContent>
			</ActionMenu>,
		);
		expect(
			screen.queryByRole("button", { name: "Run actions" }),
		).not.toBeInTheDocument();
	});

	it("does not count separators or labels as actionable", () => {
		render(
			<ActionMenu>
				<ActionMenuTrigger label="Run actions" />
				<ActionMenuContent>
					<ActionMenuLabel>Danger zone</ActionMenuLabel>
					<ActionMenuSeparator />
				</ActionMenuContent>
			</ActionMenu>,
		);
		expect(
			screen.queryByRole("button", { name: "Run actions" }),
		).not.toBeInTheDocument();
	});

	it("keeps the menu when content is wrapped in a fragment with items", () => {
		const can: Record<"edit", boolean> = { edit: true };
		render(
			<ActionMenu>
				<ActionMenuTrigger label="Run actions" />
				<ActionMenuContent>
					<>
						<ActionMenuSeparator />
						{can.edit && <ActionMenuItem>Edit</ActionMenuItem>}
					</>
				</ActionMenuContent>
			</ActionMenu>,
		);
		expect(
			screen.getByRole("button", { name: "Run actions" }),
		).toBeInTheDocument();
	});
});
