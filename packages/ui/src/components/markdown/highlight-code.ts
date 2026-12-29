import { Extension } from "@tiptap/core";
import { createHighlightPlugin } from "prosemirror-highlight";
import { createParser } from "prosemirror-highlight/shiki";
import { languageLoad, TOKEN_OPTIONS } from "../../lib/highlight";

/** The plugin reads a block again after each key, so a long one stays plain. */
const MAX_LENGTH = 10_000;

/** The plugin asks for the colors again once this one settles. */
async function settled(promise: Promise<unknown>): Promise<void> {
	await promise;
}

/** Colors the code blocks of an editor. The document stays the same. */
export const HighlightCode = Extension.create({
	name: "highlightCode",
	addProseMirrorPlugins: () => [
		createHighlightPlugin({
			nodeTypes: ["codeBlock"],
			parser: (block) => {
				const load = languageLoad(block.content, block.language, MAX_LENGTH);
				if (!load) return [];
				if (load.current === undefined) return settled(load.promise);
				if (load.current === null) return [];
				const { name, highlighter } = load.current;
				return createParser(
					highlighter,
					TOKEN_OPTIONS,
				)({
					...block,
					language: name,
				});
			},
		}),
	],
});
