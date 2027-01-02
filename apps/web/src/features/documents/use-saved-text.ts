import {
	type NewVersion,
	saveVersionMutation,
} from "@geonosis/logic/documents";
import { isTransientError } from "@geonosis/logic/errors";
import {
	type AutosaveStatus,
	useAutosave,
} from "@geonosis/ui/components/save-status";
import { noop, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useApiClient } from "../../use-api-client";

const PAUSE_MS = 2000;

interface SavedWords {
	number: number;
	text: string;
}

interface SavedTextOptions {
	document: string;
	newest: SavedWords;
	toContent: (text: string) => NewVersion["content"];
	/** What else shows the text. */
	shownBy: Parameters<typeof saveVersionMutation>[3];
}

export interface SavedTextState {
	/** What the person sees: their words, or the newest version. */
	words: string;
	/** What their words follow. */
	read: string;
	status: AutosaveStatus;
	/** Why the words are not saved yet. */
	error: unknown;
	/** Somebody else saved a version while the person was writing. */
	isOutdated: boolean;
	write: (words: string) => void;
	/** Saves without the wait for a pause. */
	saveNow: () => void;
	/** The words of the person then follow the newest version. */
	followNewest: () => void;
}

/** Saves a text while a person writes it. Each pause makes a version. */
export function useSavedText({
	document,
	newest,
	toContent,
	shownBy,
}: SavedTextOptions): SavedTextState {
	const [read, setRead] = useState(newest);
	const [words, setWords] = useState(newest.text);
	const [sent, setSent] = useState(newest.text);
	// The next save can start before React renders what this one made.
	const last = useRef(newest);
	const { mutateAsync, isPending, failureReason } = useMutation({
		...saveVersionMutation(useApiClient(), useQueryClient(), document, shownBy),
		retry: (_, error) => isTransientError(error),
	});

	const isUnsent = words !== read.text;
	const isNewer = newest.number > read.number && !isPending;
	// The answer of a save can get lost, and then the newest version is our own.
	const isOutdated = isNewer && isUnsent && newest.text !== sent;
	if (isNewer && !isOutdated) {
		setRead(newest);
		if (!isUnsent) setWords(newest.text);
	}

	const save = async (text: string) => {
		const before = last.current.number > read.number ? last.current : read;
		if (text === before.text) return;
		setSent(text);
		const { number } = await mutateAsync({
			read: before.number,
			content: toContent(text),
		});
		last.current = { number, text };
		setRead(last.current);
	};
	const autosave = useAutosave({
		value: words,
		save,
		delay: PAUSE_MS,
		enabled: !isOutdated,
	});
	const retried = isPending ? failureReason : null;
	const error =
		retried ?? (autosave.status === "failed" ? autosave.error : null);
	const unsent = error === null ? autosave.status : "failed";
	return {
		words,
		read: read.text,
		status: isUnsent || isPending ? unsent : "saved",
		error: isUnsent ? error : null,
		isOutdated,
		write: setWords,
		saveNow: () => {
			// The state says why a save failed.
			if (!isOutdated) autosave.flush().catch(noop);
		},
		followNewest: () => {
			last.current = newest;
			setRead(newest);
			autosave.flush().catch(noop);
		},
	};
}
