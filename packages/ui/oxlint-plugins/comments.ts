import { type Comment, definePlugin, defineRule } from "@oxlint/plugins";

const MAX_LINES = 3;

const MESSAGE =
	`A comment has at most ${String(MAX_LINES)} lines of text. Keep the reason that the code ` +
	"cannot show, and delete the rest. A reason that needs more carries " +
	"`oxlint-disable-next-line comments/max-lines -- <reason>`.";

const DIRECTIVE = /^\s*(?:(?:oxlint|eslint)-(?:disable|enable)|@ts-)/;

function textLines(comment: Comment): number {
	return comment.value.split("\n").filter((line) => /[^\s*]/.test(line)).length;
}

const maxLines = defineRule({
	meta: {
		type: "suggestion",
		docs: { description: "Limit the lines of text in one comment" },
	},
	create(context) {
		const { sourceCode } = context;

		const startsItsLine = ({ loc: { start } }: Comment) =>
			sourceCode.lines[start.line - 1]?.slice(0, start.column).trim() === "";

		const continues = (previous: Comment, next: Comment) =>
			previous.type === "Line" &&
			next.type === "Line" &&
			next.loc.start.line === previous.loc.end.line + 1 &&
			startsItsLine(previous) &&
			startsItsLine(next);

		return {
			Program() {
				const blocks: Comment[][] = [];
				let previous: Comment | undefined;
				for (const comment of sourceCode.getAllComments()) {
					if (DIRECTIVE.test(comment.value)) {
						previous = undefined;
						continue;
					}
					if (previous && continues(previous, comment))
						blocks.at(-1)?.push(comment);
					else blocks.push([comment]);
					previous = comment;
				}
				for (const block of blocks) {
					const [first] = block;
					const lines = block.reduce((sum, part) => sum + textLines(part), 0);
					if (first && lines > MAX_LINES)
						context.report({ loc: first.loc, message: MESSAGE });
				}
			},
		};
	},
});

export default definePlugin({
	meta: { name: "comments" },
	rules: { "max-lines": maxLines },
});
