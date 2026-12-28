import { useMemo } from "react";
import { cn } from "../../lib/utils";
import { NoValue } from "../../value/no-value";
import { PROSE_CLASS } from "./classes";
import { createMarked } from "./marked";
import { renderBlocks } from "./render-tokens";

/** Shared stateless lexer for read-only views (`lexer()` never mutates the instance). */
const VIEW_MARKED = createMarked();

export interface MarkdownViewProps {
	source: string | null | undefined;
	className?: string;
}

/** Renders read-only Markdown directly from `marked` tokens without mounting TipTap. */
export function MarkdownView({ source, className }: MarkdownViewProps) {
	const tokens = useMemo(
		() => (source ? VIEW_MARKED.lexer(source) : null),
		[source],
	);
	if (!tokens) return <NoValue className={className} />;
	return (
		<div data-slot="markdown-view" className={cn(PROSE_CLASS, className)}>
			{renderBlocks(tokens)}
		</div>
	);
}
