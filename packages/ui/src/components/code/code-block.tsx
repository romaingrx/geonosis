import { Suspense } from "react";
import { cn } from "../../lib/utils";
import { CODE_BLOCK_CLASS, languageClass } from "./classes";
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
		<pre
			data-slot="code-block"
			// The first line of the fence, which `styles/code.css` shows.
			data-info={language?.trim() === "" ? undefined : language}
			className={cn(CODE_BLOCK_CLASS, className)}
		>
			<code className={languageClass(language)}>
				<Suspense fallback={code}>
					<CodeTokens code={code} language={language} />
				</Suspense>
			</code>
		</pre>
	);
}
