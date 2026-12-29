import * as aws from "@pulumi/aws";

export interface NetworkSettings {
	availabilityZone: string;
}

/** The machine can call out. Nothing can call in. */
export function createNetwork(settings: NetworkSettings) {
	// k3s uses 10.42.0.0/16 for pods and 10.43.0.0/16 for services, so stay outside both.
	const vpc = new aws.ec2.Vpc("geonosis", { cidrBlock: "10.0.0.0/24" });
	const subnet = new aws.ec2.Subnet("geonosis", {
		vpcId: vpc.id,
		cidrBlock: vpc.cidrBlock,
		availabilityZone: settings.availabilityZone,
		// Only for calls out: GitHub has no IPv6, and a NAT gateway costs more. Set it here and not on
		// the machine: a stopped machine loses its address, and Pulumi would then replace it.
		mapPublicIpOnLaunch: true,
	});

	const gateway = new aws.ec2.InternetGateway("geonosis", { vpcId: vpc.id });
	const routes = new aws.ec2.RouteTable("geonosis", {
		vpcId: vpc.id,
		routes: [{ cidrBlock: "0.0.0.0/0", gatewayId: gateway.id }],
	});
	new aws.ec2.RouteTableAssociation("geonosis", {
		subnetId: subnet.id,
		routeTableId: routes.id,
	});

	const closed = new aws.ec2.SecurityGroup("geonosis", {
		description: "Calls out, accepts nothing",
		vpcId: vpc.id,
		ingress: [],
		egress: [
			{ protocol: "-1", fromPort: 0, toPort: 0, cidrBlocks: ["0.0.0.0/0"] },
		],
	});

	return { subnetId: subnet.id, securityGroupId: closed.id };
}
