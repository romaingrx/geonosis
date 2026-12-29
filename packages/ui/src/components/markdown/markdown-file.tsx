import { PartialFileNote } from "../file-fallback";
import { MarkdownView } from "./markdown-view";

/** A Markdown file, laid out as the text of a note, and a notice
 *  when the file has more. */
export function MarkdownFile({
	text,
	truncated,
}: {
	text: string;
	/** The file has more text than `text`. */
	truncated: boolean;
}) {
	return (
		<>
			<MarkdownView source={text} className="mx-auto max-w-4xl p-6" />
			{truncated ? <PartialFileNote /> : null}
		</>
	);
}
