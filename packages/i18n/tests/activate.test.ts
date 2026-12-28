import { i18n } from "@geonosis/i18n";
import { activateLocale } from "@geonosis/i18n/activate";
import { describe, expect, it } from "vitest";
import { z } from "zod";

describe("activateLocale", () => {
	it("activates the requested locale on the shared i18n singleton", async () => {
		await activateLocale("fr");
		expect(i18n.locale).toBe("fr");

		await activateLocale("en");
		expect(i18n.locale).toBe("en");
	});

	it("reflects the active locale on <html lang>", async () => {
		await activateLocale("fr");
		expect(document.documentElement.lang).toBe("fr");

		await activateLocale("en");
		expect(document.documentElement.lang).toBe("en");
	});

	it("moves Zod's own messages to the requested locale", async () => {
		// A generated schema states no message, so this map is the only
		// thing between the user and English.
		const schema = z.url();

		await activateLocale("fr");
		expect(schema.safeParse("nope").error?.issues[0]?.message).toBe(
			"URL invalide",
		);

		await activateLocale("en");
		expect(schema.safeParse("nope").error?.issues[0]?.message).toBe(
			"Invalid URL",
		);
	});

	it("names an empty input as required in the requested locale", async () => {
		// A form writes `null` for a cleared input and `""` for an untouched
		// one; a generated schema states no message for either.
		const schema = z.object({ title: z.string().min(1), email: z.email() });
		const firstMessage = (input: unknown) =>
			schema.safeParse({ title: input, email: input }).error?.issues[0]
				?.message;

		await activateLocale("fr");
		expect(firstMessage(null)).toBe("Ce champ est obligatoire.");

		await activateLocale("en");
		expect(firstMessage(null)).toBe("This field is required.");
		expect(firstMessage("")).toBe("This field is required.");
		expect(firstMessage(undefined)).toBe("This field is required.");
		expect(
			schema.safeParse({ title: "x", email: "" }).error?.issues[0]?.message,
		).toBe("This field is required.");
	});

	it("names a failed pattern without the pattern", async () => {
		const schema = z.string().regex(/^\d+$/);
		const message = () => schema.safeParse("x").error?.issues[0]?.message;

		await activateLocale("fr");
		expect(message()).toBe("Saisissez une valeur valide.");

		await activateLocale("en");
		expect(message()).toBe("Enter a valid value.");
	});

	it.each([
		[z.email(), "nope", "Saisissez une adresse e-mail valide."],
		[
			z.string().regex(/^-?\d{0,10}(?:\.\d{0,2})?$/),
			"1.500",
			"Saisissez un nombre avec 2 décimales au plus, p. ex. 1234,56.",
		],
		[z.string().max(10), "x".repeat(11), "Saisissez au plus 10 caractères."],
		[z.string().min(2), "x", "Saisissez au moins 2 caractères."],
		[z.array(z.string()).min(1), [], "Ce champ est obligatoire."],
		[z.array(z.string()).max(1), ["a", "b"], "Choisissez au plus 1 valeur."],
		[z.int().gte(1), 0, "Saisissez un nombre de 1 au moins."],
		[z.int().lte(5), 6, "Saisissez un nombre de 5 au plus."],
		[z.int(), Number.NaN, "Saisissez un nombre entier."],
		[z.int(), 1.5, "Saisissez un nombre entier."],
	])(
		"words a refused value for a user (%#)",
		async (schema, input, message) => {
			await activateLocale("fr");

			expect(schema.safeParse(input).error?.issues[0]?.message).toBe(message);
		},
	);

	it("keeps a schema-level message over the empty-input one", async () => {
		const schema = z.string({ error: "Name your key." });

		await activateLocale("en");
		expect(schema.safeParse(null).error?.issues[0]?.message).toBe(
			"Name your key.",
		);
	});
});
