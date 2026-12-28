import { activateLocale } from "@geonosis/i18n/activate";
import { Stepper } from "@geonosis/ui/components/stepper";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

describe("<Stepper>", () => {
	afterEach(() => activateLocale("en"));

	it("names the finished and the skipped steps in the language of the person", async () => {
		await activateLocale("fr");
		render(
			<Stepper
				steps={[
					{ id: "a", label: "Projet", status: "complete" },
					{ id: "b", label: "Dépôt", status: "skipped" },
				]}
			/>,
		);

		expect(screen.getByLabelText("Étape terminée")).toBeInTheDocument();
		expect(screen.getByLabelText("Étape ignorée")).toBeInTheDocument();
	});
});
