import type { KnipConfig } from "knip";

export default {
	ignoreIssues: {
		// The shadcn primitives keep the upstream surface, so a regenerated file
		// gives a small diff.
		"packages/ui/src/ui/**": ["exports", "types"],
		// The generator writes more than the app uses.
		"packages/api/src/generated/**": [
			"files",
			"exports",
			"types",
			"duplicates",
		],
	},
	treatConfigHintsAsErrors: true,
} satisfies KnipConfig;
