import * as aws from "@pulumi/aws";
import { z } from "zod";
import {
	awsSettings,
	bucketName,
	readConfig,
	wholeNumber,
} from "../../shared/settings.ts";
import type { AlertSettings } from "./alert.ts";
import type { BackupSettings } from "./backup.ts";
import type { GithubSettings } from "./github.ts";
import type { MachineSettings } from "./machine.ts";
import type { NetworkSettings } from "./network.ts";

export interface Settings {
	network: NetworkSettings;
	machine: MachineSettings;
	backup: BackupSettings;
	alert: AlertSettings;
	github: GithubSettings;
}

const namespaces = {
	aws: awsSettings,
	// Without an owner, the provider for GitHub looks in the account of the token.
	github: z.object({ owner: z.string().regex(/^[\w-]+$/) }),
	"geonosis-cloud": z.object({
		availabilityZone: z.string().regex(/^[a-z]+(-[a-z]+)+-\d[a-z]$/),
		image: z.string().regex(/^ami-[0-9a-f]+$/),
		instanceType: z.enum(aws.ec2.InstanceType, "Unknown instance type"),
		systemDiskGb: wholeNumber.min(20),
		dataDiskGb: wholeNumber.min(1),
		backupBucket: bucketName,
		// Nobody can shorten a lock, so a typing error must not lock for years.
		backupRetentionDays: wholeNumber.min(1).max(365),
		alertEmail: z.email(),
		repository: z.string().regex(/^[\w.-]+$/),
		rulesetId: wholeNumber.min(1),
	}),
};

export function readSettings(): Settings {
	const { "geonosis-cloud": own } = readConfig(namespaces);
	return {
		network: { availabilityZone: own.availabilityZone },
		machine: {
			image: own.image,
			instanceType: own.instanceType,
			systemDiskGb: own.systemDiskGb,
			dataDiskGb: own.dataDiskGb,
		},
		backup: {
			bucketName: own.backupBucket,
			retentionDays: own.backupRetentionDays,
		},
		alert: { email: own.alertEmail },
		github: { repository: own.repository, rulesetId: own.rulesetId },
	};
}
