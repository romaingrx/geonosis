import { beforeAll, describe, expect, it } from "vitest";
import {
	awsSettings,
	dataKeepers,
	only,
	type Resource,
	runProgram,
	typeNames,
	without,
} from "../../tests/fake-cloud.ts";

const settings = {
	...awsSettings,
	"geonosis-bootstrap:stateBucket": "example-state",
};
const bootstrap = {
	project: "geonosis-bootstrap",
	load: () => import("../src/index.ts"),
};

describe("the bootstrap program", () => {
	let resources: Resource[];
	let outputs: unknown;

	beforeAll(async () => {
		({ resources, outputs } = await runProgram(bootstrap, settings));
	});

	it("gives the bucket and the key that the other program needs", () => {
		expect(outputs).toEqual({
			stateBucket: "example-state",
			secretsKey: "alias/geonosis-pulumi",
		});
	});

	it("keeps the state and its key when someone deletes the stack", () => {
		const kept = dataKeepers(resources);
		expect(typeNames(kept).toSorted()).toEqual([
			"Alias",
			"Bucket",
			"BucketPolicy",
			"BucketPublicAccessBlock",
			"BucketVersioning",
			"Key",
		]);
		for (const { options } of kept)
			expect(options).toMatchObject({ protect: true, retainOnDelete: true });
	});

	it("keeps an overwritten state for 90 days", () => {
		expect(only(resources, "BucketVersioning").inputs).toMatchObject({
			versioningConfiguration: { status: "Enabled" },
		});
		expect(
			only(resources, "BucketLifecycleConfiguration").inputs["rules"],
		).toEqual([
			{
				id: "expire-old-versions",
				status: "Enabled",
				filter: {},
				noncurrentVersionExpiration: { noncurrentDays: 90 },
			},
		]);
	});

	it("closes the state to the public and to plain HTTP", () => {
		expect(only(resources, "BucketPublicAccessBlock").inputs).toMatchObject({
			blockPublicAcls: true,
			blockPublicPolicy: true,
			ignorePublicAcls: true,
			restrictPublicBuckets: true,
		});
		expect(only(resources, "BucketPolicy").inputs["policy"]).toMatchObject({
			Statement: [
				{
					Effect: "Deny",
					Principal: "*",
					Action: "s3:*",
					Resource: ["arn:state", "arn:state/*"],
					Condition: { Bool: { "aws:SecureTransport": "false" } },
				},
			],
		});
	});

	it("renews the key and leaves a month to cancel its deletion", () => {
		expect(only(resources, "Key").inputs).toMatchObject({
			enableKeyRotation: true,
			deletionWindowInDays: 30,
		});
	});
});

describe("the settings", () => {
	it.each(Object.keys(settings))(
		"stop the program without %s",
		async (name) => {
			await expect(
				runProgram(bootstrap, without(settings, name)),
			).rejects.toThrow(name);
		},
	);

	it.each([
		["aws:region", "nowhere"],
		["aws:allowedAccountIds", "[]"],
		["geonosis-bootstrap:stateBucket", "Not a bucket"],
	])("refuse %s = %s", async (name, value) => {
		await expect(
			runProgram(bootstrap, { ...settings, [name]: value }),
		).rejects.toThrow(name);
	});
});
