import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import { keptBucket } from "../../shared/kept-bucket.ts";
import { kept } from "../../shared/kept.ts";

export interface BackupSettings {
	bucketName: string;
	retentionDays: number;
}

/** The role `writer` can add a backup. It cannot read, change or delete one. */
export function createBackup(
	settings: BackupSettings,
	writer: pulumi.Input<string>,
) {
	const { bucket, versioning } = keptBucket("backup", {
		bucket: settings.bucketName,
		objectLockEnabled: true,
	});

	new aws.s3.BucketObjectLockConfiguration(
		"backup",
		{
			bucket: bucket.id,
			rule: {
				// With COMPLIANCE, nobody can delete a backup early, not even the owner of the account.
				defaultRetention: { mode: "COMPLIANCE", days: settings.retentionDays },
			},
		},
		{ ...kept, dependsOn: [versioning] },
	);

	new aws.s3.BucketLifecycleConfiguration(
		"backup",
		{
			bucket: bucket.id,
			rules: [
				{
					id: "expire-backups",
					status: "Enabled",
					filter: {},
					expiration: { days: settings.retentionDays },
					noncurrentVersionExpiration: { noncurrentDays: 1 },
					abortIncompleteMultipartUpload: { daysAfterInitiation: 1 },
				},
			],
		},
		{ dependsOn: [versioning] },
	);

	new aws.iam.RolePolicy("backup-writer", {
		role: writer,
		policy: {
			Version: "2012-10-17",
			Statement: [
				{
					Effect: "Allow",
					Action: ["s3:PutObject", "s3:AbortMultipartUpload"],
					Resource: pulumi.interpolate`${bucket.arn}/*`,
				},
			],
		},
	});

	return { bucketName: bucket.bucket };
}
