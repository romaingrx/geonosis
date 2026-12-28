import * as aws from "@pulumi/aws";
import type * as pulumi from "@pulumi/pulumi";

export interface AlertSettings {
	email: string;
}

const ping = { namespace: "Geonosis", metricName: "Alive" };

/** Sends an email when `sender`, the role of the machine, stops its ping, and again when it is back. */
export function createAlert(
	settings: AlertSettings,
	sender: pulumi.Input<string>,
) {
	const topic = new aws.sns.Topic("alert");
	new aws.sns.TopicSubscription("alert", {
		topic: topic.arn,
		protocol: "email",
		endpoint: settings.email,
	});

	new aws.cloudwatch.MetricAlarm("server-down", {
		alarmDescription: "The Geonosis server sent no ping for 10 minutes",
		...ping,
		statistic: "SampleCount",
		comparisonOperator: "LessThanThreshold",
		threshold: 1,
		period: 60,
		evaluationPeriods: 10,
		// By default the alarm also looks at older pings, and then it comes much later.
		evaluationWindow: { wallClockWindow: {} },
		treatMissingData: "breaching",
		alarmActions: [topic.arn],
		okActions: [topic.arn],
	});

	new aws.iam.RolePolicy("ping", {
		role: sender,
		policy: {
			Version: "2012-10-17",
			Statement: [
				{
					Effect: "Allow",
					Action: "cloudwatch:PutMetricData",
					Resource: "*",
					Condition: {
						StringEquals: { "cloudwatch:namespace": ping.namespace },
					},
				},
			],
		},
	});

	return ping;
}
