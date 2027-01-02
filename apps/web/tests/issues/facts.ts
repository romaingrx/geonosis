import { screen } from "@testing-library/react";

/** One group of facts in the sidebar, by its title. */
export const findFacts = (title: string) =>
	screen.findByRole("list", { name: title });
