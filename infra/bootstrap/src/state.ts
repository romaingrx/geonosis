import * as aws from "@pulumi/aws";
import { keptBucket } from "../../shared/kept-bucket.ts";
import { kept } from "../../shared/kept.ts";

export interface StateSettings {
	bucketName: string;
}

export function createState(settings: StateSettings) {
	const { bucket, versioning } = keptBucket("state", {
		bucket: settings.bucketName,
	});

	// A bad update or import overwrites the state. An earlier version repairs it.
	new aws.s3.BucketLifecycleConfiguration(
		"state",
		{
			bucket: bucket.id,
			rules: [
				{
					id: "expire-old-versions",
					status: "Enabled",
					filter: {},
					noncurrentVersionExpiration: { noncurrentDays: 90 },
				},
			],
		},
		{ dependsOn: [versioning] },
	);

	const key = new aws.kms.Key(
		"secrets",
		{
			description: "Encrypts the secrets in the Pulumi state of Geonosis",
			enableKeyRotation: true,
			deletionWindowInDays: 30,
		},
		kept,
	);
	const alias = new aws.kms.Alias(
		"secrets",
		{ name: "alias/geonosis-pulumi", targetKeyId: key.keyId },
		kept,
	);

	return { bucketName: bucket.bucket, keyAlias: alias.name };
}
