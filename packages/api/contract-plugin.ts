import { $, type DefinePlugin, definePluginConfig } from "@hey-api/openapi-ts";

type ContractPlugin = DefinePlugin<{ name: "contract" }>;

/**
 * Emits the path, the method, the query param names, the JSON body keys, the
 * Zod response schema and the Zod error schema of each status of each
 * operation. `@geonosis/api/testing` compares each test request and each mocked
 * response with them.
 */
const handler: ContractPlugin["Handler"] = ({ plugin }) => {
	const schemas = plugin.context.ir.components?.schemas ?? {};
	const operations: Array<{
		path: string;
		method: string;
		query: string[];
		body?: string[];
		response?: ReturnType<typeof $>;
		errors: Record<string, ReturnType<typeof $>>;
	}> = [];
	// oxlint-disable-next-line unicorn/no-array-for-each -- this is a method of the plugin, not of an array.
	plugin.forEach("operation", ({ operation }) => {
		const ref =
			operation.body?.type === "json" ? operation.body.schema.$ref : undefined;
		const properties =
			ref === undefined
				? undefined
				: schemas[ref.slice(ref.lastIndexOf("/") + 1)]?.properties;
		const response = plugin.querySymbol({
			category: "schema",
			resource: "operation",
			resourceId: operation.id,
			role: "responses",
			artifact: "zod",
		});
		const errors: Record<string, ReturnType<typeof $>> = {};
		for (const [status, error] of Object.entries(operation.responses ?? {})) {
			const errorRef = error?.schema.$ref;
			if (!/^[45]/.test(status) || errorRef === undefined) continue;
			const symbol = plugin.querySymbol({
				category: "schema",
				resource: "definition",
				resourceId: errorRef,
				artifact: "zod",
			});
			if (symbol !== undefined) errors[status] = $(symbol);
		}
		operations.push({
			path: operation.path,
			method: operation.method.toUpperCase(),
			query: Object.values(operation.parameters?.query ?? {}).map(
				(parameter) => parameter.name,
			),
			...(properties === undefined ? {} : { body: Object.keys(properties) }),
			...(response === undefined ? {} : { response: $(response) }),
			errors,
		});
	});
	const symbol = plugin.symbol("operations");
	plugin.node(
		$.const(symbol)
			.export()
			// oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- hey-api builds its DSL classes from mixin types, which the rule cannot trace to TsDsl.
			.assign($($.fromValue(operations, { layout: "pretty" })).as("const")),
	);
};

export const contractPlugin = definePluginConfig<ContractPlugin["Types"]>({
	config: {},
	dependencies: ["zod"],
	handler,
	name: "contract",
});
