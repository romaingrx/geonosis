import type * as pulumi from "@pulumi/pulumi";

/** For what holds data. Pulumi refuses to delete it, and leaves it in the account if someone forces that. */
export const kept = {
	protect: true,
	retainOnDelete: true,
} satisfies pulumi.CustomResourceOptions;
