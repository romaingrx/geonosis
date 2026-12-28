import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import { kept } from "./kept.ts";

/** A private bucket that keeps the old versions of each file and is hard to delete. */
export function keptBucket(name: string, args: aws.s3.BucketArgs) {
	const bucket = new aws.s3.Bucket(name, args, kept);

	const versioning = new aws.s3.BucketVersioning(
		name,
		{
			bucket: bucket.id,
			versioningConfiguration: { status: "Enabled" },
		},
		kept,
	);

	const publicAccess = new aws.s3.BucketPublicAccessBlock(
		name,
		{
			bucket: bucket.id,
			blockPublicAcls: true,
			blockPublicPolicy: true,
			ignorePublicAcls: true,
			restrictPublicBuckets: true,
		},
		kept,
	);

	new aws.s3.BucketPolicy(
		name,
		{
			bucket: bucket.id,
			policy: {
				Version: "2012-10-17",
				Statement: [
					{
						Sid: "DenyInsecureTransport",
						Effect: "Deny",
						Principal: "*",
						Action: "s3:*",
						Resource: [bucket.arn, pulumi.interpolate`${bucket.arn}/*`],
						Condition: { Bool: { "aws:SecureTransport": "false" } },
					},
				],
			},
		},
		// S3 refuses two changes of the access rules of one bucket at the same time.
		{ ...kept, dependsOn: [publicAccess] },
	);

	return { bucket, versioning };
}
