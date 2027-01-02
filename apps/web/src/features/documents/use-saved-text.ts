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
const LONGEST_RETRY_MS = 30_000;

const retryDelay = (failures: number, error: unknown) =>
	isTransientError(error)
		? Math.min(1000 * 2 ** (failures - 1), LONGEST_RETRY_MS)
		: null;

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
	/** The version that holds exactly these words. Null until they are saved. */
	version: number | null;
	/** What their words follow. */
	read: string;
	status: AutosaveStatus;
	/** Why the words are not saved yet. */
	error: unknown;
	/** Somebody else saved a version while the person was writing. */
	isOutdated: boolean;
	write: (words: string) => void;
	/** Saves without the wait for a pause. Resolves whether the words are saved. */
	saveNow: () => Promise<boolean>;
	/** The words of the person then follow the newest version. */
	followNewest: () => void;
	/** Gives the unsaved words up. */
	discard: () => void;
}

/** Saves a text while a person writes it. Each pause makes a version. */
export function useSavedText({
	document,
	newest,
	toContent,
	shownBy,
}: SavedTextOptions): SavedTextState {
	const [read, setRead] = useState(newest);
	// An object, so that the autosave leaves the comparison with what is saved to `save`.
	const [draft, setDraft] = useState({ text: newest.text });
	/** What was sent since the version that the person read, and can be saved. */
	const [sent, setSent] = useState<readonly string[]>([]);
	// The next save can start before React renders what this one made.
	const last = useRef(newest);
	const { mutateAsync, isPending } = useMutation(
		saveVersionMutation(useApiClient(), useQueryClient(), document, shownBy),
	);
	const follow = (version: SavedWords) => {
		setRead(version);
		setSent([]);
	};

	const words = draft.text;
	const isUnsent = words !== read.text || sent.length > 0;
	const isNewer = newest.number > read.number && !isPending;
	// The answer of a save can get lost, and then the newest version is our own.
	const isOutdated = isNewer && isUnsent && !sent.includes(newest.text);
	if (isNewer && !isOutdated) {
		follow(newest);
		setDraft({ text: isUnsent ? words : newest.text });
	}

	const save = async ({ text }: { text: string }) => {
		const before = last.current.number > read.number ? last.current : read;
		if (text === before.text && sent.length === 0) return;
		setSent((texts) => [...texts, text]);
		const { number } = await mutateAsync({
			read: before.number,
			content: toContent(text),
		}).catch((error: unknown) => {
			// A refusal is an answer, so this one is not saved.
			if (!isTransientError(error)) setSent((texts) => texts.slice(0, -1));
			throw error;
		});
		last.current = { number, text };
		follow(last.current);
	};
	const autosave = useAutosave({
		value: draft,
		save,
		delay: PAUSE_MS,
		enabled: !isOutdated,
		retryDelay,
	});
	const flush = () =>
		autosave.flush().then(
			() => true,
			() => false,
		);
	return {
		words,
		version: isUnsent ? null : read.number,
		read: read.text,
		status: isUnsent || isPending ? autosave.status : "saved",
		error: isUnsent && autosave.status === "failed" ? autosave.error : null,
		isOutdated,
		write: (text) => setDraft({ text }),
		saveNow: async () => !isOutdated && flush(),
		followNewest: () => {
			last.current = newest;
			follow(newest);
			void flush();
		},
		discard: () => {
			autosave.cancel().catch(noop);
			follow(read);
			setDraft({ text: read.text });
		},
	};
}
