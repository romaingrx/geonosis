import type { Client } from "@geonosis/api/client";
import { saveVersion } from "@geonosis/api/sdk";
import type { NewVersion, SavedVersion } from "@geonosis/api/types";
import { zSaveVersionResponse } from "@geonosis/api/zod";
import { mutationOptions, type QueryClient } from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import type { RequestError } from "../errors";
import { documentKeys } from "./keys";

/** Saves a version on top of the one that the person read. It reloads after a
 *  failure too: somebody may have saved another one, or this one was saved. */
export function saveVersionMutation(
	client: Client,
	queryClient: QueryClient,
	id: string,
	/** What else shows the content. */
	shownBy: readonly (readonly unknown[])[],
) {
	return mutationOptions<SavedVersion, RequestError, NewVersion>({
		mutationFn: (body) =>
			unwrapSdk(
				saveVersion({ client, path: { id }, body }),
				zSaveVersionResponse,
			),
		onSettled: () =>
			Promise.all(
				[documentKeys.versions(id), ...shownBy].map((queryKey) =>
					queryClient.invalidateQueries({ queryKey }),
				),
			),
	});
}
