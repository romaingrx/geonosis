import * as aws from "@pulumi/aws";
import type * as pulumi from "@pulumi/pulumi";
import { kept } from "../../shared/kept.ts";

export interface MachineSettings {
	image: string;
	instanceType: aws.ec2.InstanceType;
	systemDiskGb: number;
	dataDiskGb: number;
}

interface Place {
	availabilityZone: string;
	subnetId: pulumi.Input<string>;
	securityGroupId: pulumi.Input<string>;
}

export function createMachine(settings: MachineSettings, place: Place) {
	const role = new aws.iam.Role("machine", {
		assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({
			Service: "ec2.amazonaws.com",
		}),
	});
	// A person opens a shell through AWS, so no port and no SSH key is needed.
	// The policy that AWS offers for this can also read every secret in Parameter Store.
	new aws.iam.RolePolicy("machine-shell", {
		role: role.name,
		policy: {
			Version: "2012-10-17",
			Statement: [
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
			],
		},
	});
	const profile = new aws.iam.InstanceProfile("machine", { role: role.name });

	const instance = new aws.ec2.Instance("machine", {
		ami: settings.image,
		instanceType: settings.instanceType,
		subnetId: place.subnetId,
		vpcSecurityGroupIds: [place.securityGroupId],
		iamInstanceProfile: profile.name,
		metadataOptions: {
			httpTokens: "required",
			// One hop reaches the machine but not a pod, unless the pod uses the network of the machine.
			httpPutResponseHopLimit: 1,
		},
		rootBlockDevice: {
			volumeType: "gp3",
			volumeSize: settings.systemDiskGb,
			encrypted: true,
		},
		tags: { Name: "geonosis" },
	});

	// Apart from the machine, so that a new machine takes over the same data.
	const data = new aws.ebs.Volume(
		"data",
		{
			availabilityZone: place.availabilityZone,
			type: "gp3",
			size: settings.dataDiskGb,
			encrypted: true,
			tags: { Name: "geonosis-data" },
		},
		kept,
	);
	new aws.ec2.VolumeAttachment(
		"data",
		{
			instanceId: instance.id,
			volumeId: data.id,
			deviceName: "/dev/sdf",
			stopInstanceBeforeDetaching: true,
		},
		{ deleteBeforeReplace: true },
	);

	return {
		instanceId: instance.id,
		dataVolumeId: data.id,
		roleName: role.name,
	};
}
