import type { VersionInfo } from "@geonosis/logic/documents";
import { Changes } from "@geonosis/ui/components/changes";
import { ErrorText } from "@geonosis/ui/forms";
import { WindowDialog } from "@geonosis/ui/patterns/window-dialog";
import { type ReactNode, useState } from "react";
import { saveErrorText } from "../../components/save-error-text";
import { VersionBar } from "./version-bar";

interface ReadVersion<TWords> {
	info: VersionInfo;
	content: { content: TWords };
}

interface VersionWindowProps<TWords> {
	/** Names the document. */
	title: string;
	version: ReadVersion<TWords>;
	/** The version that the changes start from. Undefined for the first one. */
	before: ReadVersion<TWords> | undefined;
	/** The number of the newest version, which needs no restoring. */
	newest: number;
	/** The `VersionsList`. */
	list: ReactNode;
	onClose: () => void;
	/** Brings the words of this version back. */
	onRestore: () => void;
	isRestoring?: boolean;
	error?: Error | null;
	renderWords: (words: TWords) => ReactNode;
	/** The same words, with what was added and removed. */
	renderChanges: (before: TWords, after: TWords) => ReactNode;
}

/** The history of any document: one version, and what it changed. */
export function VersionWindow<TWords>({
	title,
	version,
	before,
	newest,
	list,
	onClose,
	onRestore,
	isRestoring = false,
	error = null,
	renderWords,
	renderChanges,
}: VersionWindowProps<TWords>) {
	const [isHighlighted, setIsHighlighted] = useState(true);
	const { number } = version.info;
	const since = before?.info.number;
	const words = version.content.content;
	const shown = `${number} ${since ?? ""}`;
	return (
		<Changes key={shown}>
			<WindowDialog
				title={title}
				onClose={onClose}
				aside={list}
				contentKey={shown}
				bar={
					<VersionBar
						since={since}
						isHighlighted={isHighlighted}
						onHighlightedChange={setIsHighlighted}
						canRestore={number !== newest && !isRestoring}
						onRestore={onRestore}
					/>
				}
			>
				{error === null ? null : <ErrorText>{saveErrorText(error)}</ErrorText>}
				{before && isHighlighted
					? renderChanges(before.content.content, words)
					: renderWords(words)}
			</WindowDialog>
		</Changes>
	);
}
