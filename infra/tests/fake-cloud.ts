import * as pulumi from "@pulumi/pulumi";
import { MockMonitor } from "@pulumi/pulumi/runtime/mocks.js";
import { vi } from "vitest";
import { z } from "zod";

const requestSchema = z.object({
	type: z.string(),
	name: z.string(),
	inputs: z.record(z.string(), z.unknown()),
});

interface Options {
	protect: boolean;
	retainOnDelete: boolean;
	importId: string;
}

const optionsSource = z.custom<{
	getType: () => string;
	getName: () => string;
	getProtect: () => boolean | undefined;
	getRetainondelete: () => boolean | undefined;
	getImportid: () => string;
}>();

function readOptions(
	source: z.infer<typeof optionsSource>,
): [key: string, Options] {
	return [
		`${source.getType()} ${source.getName()}`,
		{
			protect: source.getProtect() ?? false,
			retainOnDelete: source.getRetainondelete() ?? false,
			importId: source.getImportid(),
		},
	];
}

/** Something that a program asks the cloud to create. */
export interface Resource extends z.infer<typeof requestSchema> {
	options: Options;
}

export interface Program {
	project: string;
	load: () => Promise<Record<string, unknown>>;
}

/**
 * Runs a whole program with these settings and returns what it asks for.
 * Nothing leaves this process.
 */
export async function runProgram(
	{ project, load }: Program,
	settings: Record<string, string>,
) {
	const requests: z.infer<typeof requestSchema>[] = [];
	// Pulumi gives the options of a resource to its monitor, but not to the mocks.
	const monitor = vi.spyOn(MockMonitor.prototype, "registerResource");

	const mocks: pulumi.runtime.Mocks = {
		newResource(args) {
			const request = requestSchema.parse(args);
			requests.push(request);
			return {
				id: `${request.name}-id`,
				state: { ...request.inputs, arn: `arn:${request.name}` },
			};
		},
		call({ token }) {
			throw new Error(`The program asks the cloud for ${token}`);
		},
	};
	await pulumi.runtime.setMocks(mocks, project);
	pulumi.runtime.setAllConfig(settings);

	try {
		vi.resetModules();
		const program = await load();
		const outputs = await new Promise((resolve) => {
			pulumi.output({ ...program }).apply(resolve);
		});
		await pulumi.runtime.disconnect();
		const options = new Map(
			monitor.mock.calls.map(([raw]) => readOptions(optionsSource.parse(raw))),
		);
		const resources = requests.map(({ type, name, inputs }): Resource => {
			const found = options.get(`${type} ${name}`);
			if (found === undefined) throw new Error(`No options: ${name}`);
			return { type, name, inputs, options: found };
		});
		return { outputs, resources };
	} finally {
		monitor.mockRestore();
	}
}

/** `aws:s3/bucket:Bucket` is a `Bucket`. */
export function typeName({ type }: Resource) {
	return type.slice(type.lastIndexOf(":") + 1);
}

export function typeNames(resources: Resource[]) {
	return resources.map((resource) => typeName(resource));
}

/** The one resource of this type. Fails if there are none or several. */
export function only(resources: Resource[], type: string) {
	const [found, ...others] = resources.filter(
		(resource) => typeName(resource) === type,
	);
	if (found === undefined) throw new Error(`There is no ${type}`);
	if (others.length > 0) throw new Error(`There are several ${type}`);
	return found;
}

const dataKeeperTypes = new Set([
	"Alias",
	"Bucket",
	"BucketObjectLockConfiguration",
	"BucketPolicy",
	"BucketPublicAccessBlock",
	"BucketVersioning",
	"Key",
	"Repository",
	"Volume",
]);

/** The resources that hold data, and those that keep it safe and readable. */
export function dataKeepers(resources: Resource[]) {
	return resources.filter((resource) =>
		dataKeeperTypes.has(typeName(resource)),
	);
}

export const awsSettings = {
	"aws:region": "eu-north-1",
	"aws:allowedAccountIds": '["123456789012"]',
};

export function without(settings: Record<string, string>, missing: string) {
	return Object.fromEntries(
		Object.entries(settings).filter(([name]) => name !== missing),
	);
}
