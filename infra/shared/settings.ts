import * as pulumi from "@pulumi/pulumi";
import { z } from "zod";

type Namespaces = Record<string, z.ZodObject>;

/**
 * Reads the settings that the schemas name, by namespace: `aws:region` is
 * `region` in `aws`. Stops the program with the full name of each setting that
 * is missing or wrong.
 */
export function readConfig<Shape extends Namespaces>(namespaces: Shape) {
	const values = Object.fromEntries(
		Object.entries(namespaces).map(([namespace, { shape }]) => {
			const config = new pulumi.Config(namespace);
			return [
				namespace,
				Object.fromEntries(
					Object.keys(shape).map((name) => [name, config.get(name)]),
				),
			];
		}),
	);
	const result = z.object(namespaces).safeParse(values);
	if (result.success) return result.data;
	const problems = result.error.issues.map(
		({ path, message }) => `${path.join(":")}: ${message}`,
	);
	throw new Error(`Wrong settings\n${problems.join("\n")}`);
}

/** Pulumi gives every setting as text. */
export const wholeNumber = z.coerce.number().int();

/** What S3 accepts as the name of a bucket. */
export const bucketName = z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/);

/**
 * The provider for AWS reads these itself, but starts without them. It would then
 * create everything in the account that the person happens to be signed in to.
 */
export const awsSettings = z.object({
	region: z.string().regex(/^[a-z]+(-[a-z]+)+-\d$/),
	allowedAccountIds: z
		.string()
		.regex(/^\["\d{12}"\]$/, 'Expected ["<12 digits>"]'),
});
