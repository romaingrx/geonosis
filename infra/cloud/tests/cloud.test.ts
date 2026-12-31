import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import {
	awsSettings,
	dataKeepers,
	only,
	type Resource,
	runProgram,
	typeName,
	typeNames,
	without,
} from "../../tests/fake-cloud.ts";

const settings = {
	...awsSettings,
	"github:owner": "example-owner",
	"geonosis-cloud:availabilityZone": "eu-north-1a",
	"geonosis-cloud:image": "ami-0123456789abcdef0",
	"geonosis-cloud:instanceType": "r8g.4xlarge",
	"geonosis-cloud:systemDiskGb": "200",
	"geonosis-cloud:dataDiskGb": "50",
	"geonosis-cloud:backupBucket": "example-backup",
	"geonosis-cloud:backupRetentionDays": "45",
	"geonosis-cloud:alertEmail": "someone@example.com",
	"geonosis-cloud:repository": "example",
	"geonosis-cloud:rulesetId": "7",
};
const cloud = {
	project: "geonosis-cloud",
	load: () => import("../src/index.ts"),
};

const policySchema = z.object({
	Statement: z.array(z.record(z.string(), z.unknown())),
});

describe("the cloud program", () => {
	let resources: Resource[];
	let outputs: unknown;

	beforeAll(async () => {
		({ resources, outputs } = await runProgram(cloud, settings));
	});

	it("gives what the scripts on the machine need, and nothing else", () => {
		expect(outputs).toEqual({
			instanceId: "machine-id",
			dataVolumeId: "data-id",
			backupBucket: "example-backup",
			pingNamespace: "Geonosis",
			pingMetric: "Alive",
		});
	});

	it("manages this and nothing else", () => {
		expect(typeNames(resources).toSorted()).toEqual([
			"ActionsRepositoryPermissions",
			"BranchDefault",
			"Bucket",
			"BucketLifecycleConfiguration",
			"BucketObjectLockConfiguration",
			"BucketPolicy",
			"BucketPublicAccessBlock",
			"BucketVersioning",
			"Instance",
			"InstanceProfile",
			"InternetGateway",
			"MetricAlarm",
			"Repository",
			"RepositoryRuleset",
			"RepositoryVulnerabilityAlerts",
			"Role",
			"RolePolicy",
			"RolePolicy",
			"RolePolicy",
			"RouteTable",
			"RouteTableAssociation",
			"SecurityGroup",
			"Subnet",
			"Topic",
			"TopicSubscription",
			"Volume",
			"VolumeAttachment",
			"Vpc",
			"WorkflowRepositoryPermissions",
		]);
	});

	it("keeps the data, the backups and the repository when someone deletes the stack", () => {
		const kept = dataKeepers(resources);
		expect(typeNames(kept).toSorted()).toEqual([
			"Bucket",
			"BucketObjectLockConfiguration",
			"BucketPolicy",
			"BucketPublicAccessBlock",
			"BucketVersioning",
			"Repository",
			"Volume",
		]);
		for (const { options } of kept)
			expect(options).toMatchObject({ protect: true, retainOnDelete: true });
	});

	it("lets nobody call the machine", () => {
		expect(only(resources, "SecurityGroup").inputs["ingress"]).toEqual([]);
		const machine = only(resources, "Instance").inputs;
		expect(machine["vpcSecurityGroupIds"]).toEqual(["geonosis-id"]);
		expect(machine).not.toHaveProperty("keyName");
	});

	it("lets the machine call out", () => {
		expect(only(resources, "Subnet").inputs["mapPublicIpOnLaunch"]).toBe(true);
		// With this on the machine, a preview would replace a machine that was stopped.
		expect(only(resources, "Instance").inputs).not.toHaveProperty(
			"associatePublicIpAddress",
		);
		expect(only(resources, "SecurityGroup").inputs["egress"]).toEqual([
			{ protocol: "-1", fromPort: 0, toPort: 0, cidrBlocks: ["0.0.0.0/0"] },
		]);
		expect(only(resources, "RouteTable").inputs["routes"]).toEqual([
			{ cidrBlock: "0.0.0.0/0", gatewayId: "geonosis-id" },
		]);
	});

	it("keeps the credentials of the machine away from the pods", () => {
		expect(only(resources, "Instance").inputs["metadataOptions"]).toEqual({
			httpTokens: "required",
			httpPutResponseHopLimit: 1,
		});
	});

	it("puts an encrypted data disk beside the machine, not inside it", () => {
		expect(only(resources, "Volume").inputs).toMatchObject({
			availabilityZone: "eu-north-1a",
			size: 50,
			encrypted: true,
		});
		expect(only(resources, "Subnet").inputs["availabilityZone"]).toBe(
			"eu-north-1a",
		);
		expect(only(resources, "VolumeAttachment").inputs).toMatchObject({
			instanceId: "machine-id",
			volumeId: "data-id",
		});
		expect(only(resources, "Instance").inputs["rootBlockDevice"]).toMatchObject(
			{
				volumeSize: 200,
				encrypted: true,
			},
		);
	});

	it("locks each backup, and deletes it only after the lock ends", () => {
		expect(only(resources, "Bucket").inputs["objectLockEnabled"]).toBe(true);
		expect(
			only(resources, "BucketObjectLockConfiguration").inputs["rule"],
		).toEqual({ defaultRetention: { mode: "COMPLIANCE", days: 45 } });
		expect(
			only(resources, "BucketLifecycleConfiguration").inputs["rules"],
		).toMatchObject([
			{
				status: "Enabled",
				expiration: { days: 45 },
				noncurrentVersionExpiration: { noncurrentDays: 1 },
			},
		]);
	});

	it("gives the machine these rights and no others", () => {
		// A role can also carry rights itself.
		expect(Object.keys(only(resources, "Role").inputs)).toEqual([
			"assumeRolePolicy",
		]);
		const statements = resources
			.filter((resource) => typeName(resource) === "RolePolicy")
			.flatMap(({ inputs }) => policySchema.parse(inputs["policy"]).Statement);
		expect(new Set(statements)).toEqual(
			new Set([
				{
					Effect: "Allow",
					Action: [
						"ssm:UpdateInstanceInformation",
						"ssmmessages:CreateControlChannel",
						"ssmmessages:CreateDataChannel",
						"ssmmessages:OpenControlChannel",
						"ssmmessages:OpenDataChannel",
					],
					Resource: "*",
				},
				{
					Effect: "Allow",
					Action: ["s3:PutObject", "s3:AbortMultipartUpload"],
					Resource: "arn:backup/*",
				},
				{
					Effect: "Allow",
					Action: "cloudwatch:PutMetricData",
					Resource: "*",
					Condition: { StringEquals: { "cloudwatch:namespace": "Geonosis" } },
				},
			]),
		);
	});

	it("sends an email when the pings stop, and when they are back", () => {
		expect(only(resources, "MetricAlarm").inputs).toEqual({
			alarmDescription: "The Geonosis server sent no ping for 10 minutes",
			namespace: "Geonosis",
			metricName: "Alive",
			statistic: "SampleCount",
			comparisonOperator: "LessThanThreshold",
			threshold: 1,
			period: 60,
			evaluationPeriods: 10,
			evaluationWindow: { wallClockWindow: {} },
			treatMissingData: "breaching",
			alarmActions: ["arn:alert"],
			okActions: ["arn:alert"],
		});
		expect(only(resources, "TopicSubscription").inputs).toMatchObject({
			topic: "arn:alert",
			protocol: "email",
			endpoint: "someone@example.com",
		});
	});

	it.each([
		["Repository", "example"],
		["BranchDefault", "example"],
		["RepositoryVulnerabilityAlerts", "example"],
		["ActionsRepositoryPermissions", "example"],
		["WorkflowRepositoryPermissions", "example"],
		["RepositoryRuleset", "example:7"],
	])(
		"takes over the %s that exists, and cannot delete it",
		(type, importId) => {
			expect(only(resources, type).options).toMatchObject({
				importId,
				protect: true,
				retainOnDelete: true,
			});
		},
	);

	it("lets a change reach main only through a squash with green checks", () => {
		expect(only(resources, "BranchDefault").inputs["branch"]).toBe("main");
		expect(only(resources, "RepositoryRuleset").inputs).toEqual({
			name: "main",
			repository: "example",
			target: "branch",
			enforcement: "active",
			conditions: { refName: { includes: ["~DEFAULT_BRANCH"], excludes: [] } },
			rules: {
				deletion: true,
				nonFastForward: true,
				requiredLinearHistory: true,
				pullRequest: {
					allowedMergeMethods: ["squash"],
					dismissStaleReviewsOnPush: true,
					requireCodeOwnerReview: false,
					requireLastPushApproval: false,
					requiredApprovingReviewCount: 0,
					requiredReviewThreadResolution: true,
				},
				requiredStatusChecks: {
					strictRequiredStatusChecksPolicy: true,
					doNotEnforceOnCreate: false,
					requiredChecks: ["check", "hawk", "title"].map((context) => ({
						context,
						integrationId: 15_368,
					})),
				},
			},
		});
	});

	it("keeps the repository public, squashes, and looks for secrets", () => {
		expect(only(resources, "Repository").inputs).toEqual({
			name: "example",
			description:
				"Project management where agents do the work and plain code decides when it may land",
			visibility: "public",
			hasIssues: true,
			hasProjects: true,
			hasWiki: false,
			hasDiscussions: false,
			allowSquashMerge: true,
			allowMergeCommit: false,
			allowRebaseMerge: false,
			allowAutoMerge: false,
			squashMergeCommitTitle: "PR_TITLE",
			squashMergeCommitMessage: "BLANK",
			deleteBranchOnMerge: true,
			securityAndAnalysis: {
				secretScanning: { status: "enabled" },
				secretScanningPushProtection: { status: "enabled" },
			},
		});
		expect(
			only(resources, "RepositoryVulnerabilityAlerts").inputs["enabled"],
		).toBe(true);
	});

	it("gives workflows no right to write by default, and only pinned actions", () => {
		expect(
			only(resources, "WorkflowRepositoryPermissions").inputs,
		).toMatchObject({
			defaultWorkflowPermissions: "read",
			canApprovePullRequestReviews: false,
		});
		expect(
			only(resources, "ActionsRepositoryPermissions").inputs,
		).toMatchObject({ enabled: true, shaPinningRequired: true });
	});
});

describe("the settings", () => {
	it.each(Object.keys(settings))(
		"stop the program without %s",
		async (name) => {
			await expect(runProgram(cloud, without(settings, name))).rejects.toThrow(
				name,
			);
		},
	);

	it.each([
		["aws:region", "nowhere"],
		["aws:allowedAccountIds", "[]"],
		["github:owner", "<owner of the repository>"],
		["geonosis-cloud:availabilityZone", "nowhere"],
		["geonosis-cloud:image", "ubuntu"],
		["geonosis-cloud:instanceType", "r8g.enormous"],
		["geonosis-cloud:systemDiskGb", "1"],
		["geonosis-cloud:dataDiskGb", "0"],
		["geonosis-cloud:dataDiskGb", "1.5"],
		["geonosis-cloud:backupBucket", ""],
		["geonosis-cloud:backupRetentionDays", "0"],
		["geonosis-cloud:backupRetentionDays", "1.5"],
		["geonosis-cloud:backupRetentionDays", "3000"],
		["geonosis-cloud:alertEmail", "someone"],
		["geonosis-cloud:repository", ""],
		["geonosis-cloud:rulesetId", "main"],
	])("refuse %s = %s", async (name, value) => {
		await expect(
			runProgram(cloud, { ...settings, [name]: value }),
		).rejects.toThrow(name);
	});

	it("names every wrong setting at once", async () => {
		const wrong = {
			...without(settings, "geonosis-cloud:image"),
			"geonosis-cloud:dataDiskGb": "1.5",
		};
		await expect(runProgram(cloud, wrong)).rejects.toThrow(
			/geonosis-cloud:image: .*\ngeonosis-cloud:dataDiskGb: /u,
		);
	});
});
