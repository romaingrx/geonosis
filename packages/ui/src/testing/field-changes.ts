/**
 * Steps that change one field of the shared form fields, found by its
 * accessible name. A custom field writes its own step next to its test.
 */

import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export interface FieldChange {
	field: string;
	change: (user: UserEvent) => Promise<void>;
}

export function typeInto(field: string, text: string): FieldChange {
	return {
		field,
		change: (user) =>
			user.type(screen.getByRole("textbox", { name: field }), text),
	};
}

export function toggleSwitch(field: string): FieldChange {
	return {
		field,
		change: (user) => user.click(screen.getByRole("switch", { name: field })),
	};
}

export function pickOption(
	field: string,
	option: string | RegExp,
): FieldChange {
	return {
		field,
		change: async (user) => {
			await user.click(screen.getByRole("combobox", { name: field }));
			await user.click(await screen.findByRole("option", { name: option }));
		},
	};
}
