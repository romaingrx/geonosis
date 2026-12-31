import type { UserConfig } from "@hey-api/openapi-ts";
import { contractPlugin } from "./contract-plugin";

/** The settings of the client that `input`, an OpenAPI file, gives in the
 *  folder `output`. */
export function clientConfig(input: string, output: string): UserConfig {
	return {
		input,
		output: { path: output, entryFile: false },
		plugins: [
			contractPlugin(),
			"@hey-api/client-fetch",
			// Each call names its client. The default one has no server address.
			{ name: "@hey-api/sdk", client: false },
			// An enum is also a constant, so code can list its values.
			{ name: "@hey-api/typescript", enums: "javascript" },
			{
				name: "zod",
				compatibilityVersion: 4,
				// The server can write a time with an offset, such as `+00:00`.
				dates: { offset: true },
				$resolvers: {
					// JSON carries an int64 as a number, and its type is `number`.
					number: ({ $, plugin, schema }) =>
						schema.format === "int64"
							? $(plugin.imports.z).attr("int").call()
							: undefined,
				},
			},
			// A handler without a response fails, so each test states its data.
			{ name: "msw", source: [] },
		],
	};
}
