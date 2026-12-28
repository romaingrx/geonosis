import { ConfirmProvider } from "@geonosis/ui/components/confirm-dialog";
import { Form } from "@geonosis/ui/forms";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import {
	type RenderNavigationBlocker,
	type NavigationBlockerOptions,
	NavigationBlockerProvider,
} from "../src/forms/navigation-blocker";

interface Values {
	name: string;
}

/** The host only registers the field. It never reads `formState.isDirty`. */
function Harness() {
	const form = useForm<Values>({ defaultValues: { name: "" } });
	return (
		<Form {...form}>
			<input aria-label="Name" {...form.register("name")} />
		</Form>
	);
}

describe("Form navigation guard", () => {
	it("guards a dirty form whose host never reads `isDirty`", async () => {
		const user = userEvent.setup();
		let guard: NavigationBlockerOptions | undefined;
		const capture = (options: NavigationBlockerOptions) => {
			guard = options;
		};
		const captureGuard: RenderNavigationBlocker = (options) => {
			capture(options);
			return null;
		};
		render(
			<ConfirmProvider>
				<NavigationBlockerProvider renderNavigationBlocker={captureGuard}>
					<Harness />
				</NavigationBlockerProvider>
			</ConfirmProvider>,
		);
		if (!guard) throw new Error("the form registered no navigation guard");
		expect(guard.enableBeforeUnload()).toBe(false);

		await user.type(screen.getByRole("textbox", { name: "Name" }), "geonosis");

		expect(guard.enableBeforeUnload()).toBe(true);
	});
});
