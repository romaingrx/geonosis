import { Heading } from "@geonosis/ui/components/heading";
import {
	SettingsDangerAction,
	SettingsGroup,
	SettingsRow,
	SettingsSection,
} from "@geonosis/ui/patterns/settings";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

describe("SettingsSection", () => {
	it("ranks the content headings under its title", () => {
		render(
			<SettingsSection title="Profile">
				<Heading size="section">Ada</Heading>
			</SettingsSection>,
		);
		expect(
			screen.getByRole("heading", { level: 3, name: "Ada" }),
		).toBeInTheDocument();
	});

	it("keeps the level of the content headings without a title", () => {
		render(
			<SettingsSection>
				<Heading size="section">Ada</Heading>
			</SettingsSection>,
		);
		expect(
			screen.getByRole("heading", { level: 2, name: "Ada" }),
		).toBeInTheDocument();
	});

	it("renders the title + children", () => {
		render(
			<SettingsSection title="Danger zone">
				<SettingsGroup>
					<SettingsRow title="Delete run" description="Cannot be undone.">
						<SettingsDangerAction>Delete run…</SettingsDangerAction>
					</SettingsRow>
				</SettingsGroup>
			</SettingsSection>,
		);
		expect(screen.getByText("Danger zone")).toBeInTheDocument();
		expect(screen.getByText("Delete run")).toBeInTheDocument();
		// By role, not text: the row title is also "Delete run", so a
		// text query would pass even if the button's label regressed.
		expect(
			screen.getByRole("button", { name: "Delete run…" }),
		).toBeInTheDocument();
	});

	it("renders the leading mark before the title", () => {
		render(
			<SettingsRow leading={<span>Logo</span>} title="Claude">
				<button type="button">Disconnect</button>
			</SettingsRow>,
		);
		const logo = screen.getByText("Logo");
		const title = screen.getByText("Claude");
		expect(
			logo.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("tints the card and title for the destructive variant", () => {
		render(<SettingsSection variant="destructive" title="Danger zone" />);
		const title = screen.getByText("Danger zone");
		expect(title).toHaveClass("text-destructive");
		expect(title.closest('[data-slot="settings-section"]')).toHaveClass(
			"border-destructive/30",
		);
	});

	it("stays neutral by default", () => {
		render(<SettingsSection title="Appearance" />);
		expect(screen.getByText("Appearance")).not.toHaveClass("text-destructive");
	});
});

describe("SettingsDangerAction", () => {
	it("fires onClick", async () => {
		const user = userEvent.setup();
		const onClick = vi.fn();
		render(
			<SettingsDangerAction onClick={onClick}>
				Revoke all…
			</SettingsDangerAction>,
		);
		await user.click(screen.getByRole("button", { name: "Revoke all…" }));
		expect(onClick).toHaveBeenCalledOnce();
	});
});
