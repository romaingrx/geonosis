import * as github from "@pulumi/github";
import { kept } from "../../shared/kept.ts";

export interface GithubSettings {
	repository: string;
	rulesetId: number;
}

const githubActions = 15_368;

export function configureGithub({ repository, rulesetId }: GithubSettings) {
	// All of this exists already. Pulumi takes it over, and changes what differs from this file.
	const existing = { ...kept, import: repository };

	new github.Repository(
		"repository",
		{
			name: repository,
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
		},
		existing,
	);
	// The rules below hold for the default branch, whichever it is.
	new github.BranchDefault(
		"default-branch",
		{ repository, branch: "main" },
		existing,
	);
	new github.RepositoryVulnerabilityAlerts(
		"vulnerability-alerts",
		{ repository, enabled: true },
		existing,
	);
	new github.ActionsRepositoryPermissions(
		"actions",
		{
			repository,
			enabled: true,
			allowedActions: "all",
			shaPinningRequired: true,
		},
		existing,
	);
	new github.WorkflowRepositoryPermissions(
		"workflow-token",
		{
			repository,
			defaultWorkflowPermissions: "read",
			canApprovePullRequestReviews: false,
		},
		existing,
	);
	new github.RepositoryRuleset(
		"main",
		{
			name: "main",
			repository,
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
		{ ...existing, import: `${repository}:${String(rulesetId)}` },
	);
}
