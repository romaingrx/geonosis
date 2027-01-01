import { notFound } from "@tanstack/react-router";

interface NumberSchema {
	safeParse: (
		text: string,
	) => { success: true; data: number } | { success: false };
}

/** The parameter of a page that shows one numbered record. */
export const numberParams = (schema: NumberSchema) => ({
	parse: ({ number }: { number: string }) => {
		const parsed = schema.safeParse(number);
		if (!parsed.success) throw notFound();
		return { number: parsed.data };
	},
	stringify: ({ number }: { number: number }) => ({ number: String(number) }),
});
