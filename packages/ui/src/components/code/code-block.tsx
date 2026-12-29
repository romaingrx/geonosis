import { Suspense } from "react";
import { lazyComponent } from "../../lib/lazy-component";
import { cn } from "../../lib/utils";
import { CODE_BLOCK_CLASS } from "./classes";

// The highlighter must stay out of the code of the first paint.
const Tokens = lazyComponent(() =>
	import("./code-tokens").then((module) => module.CodeTokens),
);

export interface CodeBlockProps {
	code: string;
	/** A name such as `ts` or `rust`. Without one, the code has one color. */
	language?: string | null;
	className?: string;
}

/** Shows a code in a box. The text shows at once, and its colors follow. */
export function CodeBlock({ code, language, className }: CodeBlockProps) {
	return (
		<pre data-slot="code-block" className={cn(CODE_BLOCK_CLASS, className)}>
			<code>
				{language ? (
					<Suspense fallback={code}>
						<Tokens code={code} language={language} />
					</Suspense>
				) : (
					code
				)}
			</code>
		</pre>
	);
}
