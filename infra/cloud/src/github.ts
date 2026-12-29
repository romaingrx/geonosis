import * as github from "@pulumi/github";

export interface GithubSettings {
	repository: string;
	/** The ruleset exists already. Pulumi takes it over, and changes it if it differs from this file. */
	rulesetId: number;
}

const githubActions = 15_368;

export function createGithubRules(settings: GithubSettings) {
	new github.RepositoryRuleset(
		"main",
		{
			name: "main",
			repository: settings.repository,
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
						integrationId: githubActions,
					})),
				},
			},
		},
		{
			protect: true,
			import: `${settings.repository}:${String(settings.rulesetId)}`,
		},
	);
}
