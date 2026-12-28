import { type ReactNode, Suspense } from "react";
import { lazyComponent } from "../../lib/lazy-component";
import type { MarkdownEditorProps } from "./markdown-editor";

// TipTap must stay out of the code of the first paint.
const Editor = lazyComponent(() =>
	import("./markdown-editor").then((module) => module.MarkdownEditor),
);

interface LazyMarkdownEditorProps extends MarkdownEditorProps {
	/** Shows while the code of the editor loads. */
	fallback: ReactNode;
}

export function LazyMarkdownEditor({
	fallback,
	...props
}: LazyMarkdownEditorProps) {
	return (
		<Suspense fallback={fallback}>
			<Editor {...props} />
		</Suspense>
	);
}
