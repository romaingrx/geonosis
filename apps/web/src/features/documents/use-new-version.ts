import {
	type NewVersion,
	saveVersionMutation,
} from "@geonosis/logic/documents";
import type { RequestError } from "@geonosis/logic/errors";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useApiClient } from "../../use-api-client";

interface NewVersionOptions<TContent> {
	document: string;
	newest: { number: number; content: TContent };
	/** What else shows the content. */
	shownBy: Parameters<typeof saveVersionMutation>[3];
}

export interface NewVersionState {
	isSent: boolean;
	/** Somebody saved a version after the one that the person read. */
	isOutdated: boolean;
	error: RequestError | null;
	/** The words of the person then follow the newest version. */
	followNewest: () => void;
}

/** Saves a version on top of the one that the person read. */
export function useNewVersion<TContent>({
	document,
	newest,
	shownBy,
}: NewVersionOptions<TContent>) {
	const [read, setRead] = useState(newest);
	const { mutate, error, isPending, isSuccess, reset } = useMutation(
		saveVersionMutation(useApiClient(), useQueryClient(), document, shownBy),
	);
	const isSent = isPending || isSuccess;
	const state: NewVersionState = {
		isSent,
		isOutdated: newest.number !== read.number && !isSent,
		error,
		followNewest: () => {
			reset();
			setRead(newest);
		},
	};
	return {
		/** What the person read before they wrote. */
		read: read.content,
		save: (content: NewVersion["content"], onSaved: () => void) =>
			mutate({ read: read.number, content }, { onSuccess: onSaved }),
		state,
	};
}
