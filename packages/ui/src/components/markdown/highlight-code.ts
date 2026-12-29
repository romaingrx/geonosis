import { Extension } from "@tiptap/core";
import { createHighlightPlugin } from "prosemirror-highlight";
import { createParser } from "prosemirror-highlight/shiki";
import { requestLanguage, TOKEN_OPTIONS } from "../../lib/highlight";

/** Colors the code blocks of an editor. The document stays the same. */
export const HighlightCode = Extension.create({
	name: "highlightCode",
	addProseMirrorPlugins: () => [
		createHighlightPlugin({
			nodeTypes: ["codeBlock"],
			parser: (block) => {
				const load = requestLanguage(block.content, block.language);
				if (!load) return [];
				if (load.current === undefined)
					return load.promise.then(() => undefined);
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
