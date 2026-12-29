import { Suspense } from "react";
import { cn } from "../../lib/utils";
import { CODE_BLOCK_CLASS } from "./classes";
import { CodeTokens } from "./code-tokens";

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
			{/* oxlint-disable-next-line tailwind-classes/no-concatenated-classes -- not a style: a paste into an editor reads the language from it. */}
			<code className={language ? `language-${language}` : undefined}>
				{language ? (
					<Suspense fallback={code}>
						<CodeTokens code={code} language={language} />
					</Suspense>
				) : (
					code
				)}
			</code>
		</pre>
	);
}
