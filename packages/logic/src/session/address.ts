import type { AskGithubData } from "@geonosis/api/types";

const WAY_TO_GITHUB: AskGithubData["url"] = "/api/session/github";

/** Where the browser itself goes to sign in, and then to the page `returnTo`. */
export const signInAddress = (returnTo: string): string =>
	`${WAY_TO_GITHUB}?${new URLSearchParams({ return_to: returnTo }).toString()}`;
