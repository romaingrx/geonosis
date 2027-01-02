import type { AtifRecord } from "@geonosis/api/types";
import { i18n } from "@geonosis/i18n";
import { placeMessages, turnsOf } from "@geonosis/logic/conversations";
import { atifRecords } from "@geonosis/logic/testing";
import { FixedNow } from "@geonosis/ui/components/timezone";
import { UIProvider } from "@geonosis/ui/providers/ui-provider";
import { I18nProvider } from "@lingui/react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { ConversationPanel } from "../../src/features/issues/conversation/conversation-panel";

const run = atifRecords();
const AT_WORK = [
	run.message("Fold constants"),
	run.words("I look first."),
	run.call("1", "Read", { file_read: { path: "fold.py" } }),
	run.result("1", "def fold(): ..."),
	run.words("It folds **plus**."),
	run.message("Leave powers out"),
	run.call("2", "Bash", { shell_command: { command: "pytest" } }),
	run.result("2", "1 failed", true),
	run.call("3", "ask", undefined, { question: "Sure?" }),
];

const sheetWith = (records: ReadonlyArray<AtifRecord>, isOver: boolean) => (
	<I18nProvider i18n={i18n}>
		<UIProvider
			theme="light"
			onThemeChange={() => {}}
			renderNavigationBlocker={() => null}
		>
			<FixedNow now={new Date("2027-01-01T19:41:06Z")}>
				<ConversationPanel
					open
					onClose={() => {}}
					title="Build"
					run="1"
					turns={placeMessages(turnsOf(records, isOver), []).turns}
					result={isOver ? "All done." : undefined}
				/>
			</FixedNow>
		</UIProvider>
	</I18nProvider>
);

const button = (name: string | RegExp) => screen.getByRole("button", { name });

it("starts with what was said and one line for the work of each turn", async () => {
	render(sheetWith(AT_WORK, false));

	expect(button("Worked for 4s, read 1 file")).toBeVisible();
	expect(
		button("Working for 3m, ran 1 command, used 1 tool, 1 failed"),
	).toBeVisible();
	expect(await screen.findByText("plus")).toBeVisible();
	expect(screen.getByText("Leave powers out")).toBeVisible();
	expect(screen.getByText("Using")).toHaveTextContent("Using ask");
	expect(screen.queryByText("I look first.")).toBeNull();
});

it("opens a turn, and then a step, and new steps fold nothing", async () => {
	const { rerender } = render(sheetWith(AT_WORK, false));

	await userEvent.click(button(/^Working/));
	expect(screen.queryByText("1 failed", { selector: "code" })).toBeNull();
	await userEvent.click(button("Ran pytest failed"));
	expect(screen.getByText("1 failed", { selector: "code" })).toBeVisible();

	rerender(sheetWith([...AT_WORK, run.words("One more.")], false));
	expect(screen.getByText("1 failed", { selector: "code" })).toBeVisible();
	expect(screen.getAllByText("One more.")).not.toHaveLength(0);
});

it("opens and folds all work with one button", async () => {
	render(sheetWith(AT_WORK, false));

	await userEvent.click(button("Open all work"));
	expect(screen.getByText("I look first.")).toBeVisible();
	expect(button("Ran pytest failed")).toBeVisible();

	await userEvent.click(button("Fold all work"));
	expect(screen.queryByText("I look first.")).toBeNull();
});

it("says what stopped and what the run handed in once it is over", async () => {
	render(sheetWith(AT_WORK, true));

	expect(screen.getByText("All done.")).toBeVisible();
	await userEvent.click(button("Open all work"));
	expect(button("Used ask stopped")).toBeVisible();
});
