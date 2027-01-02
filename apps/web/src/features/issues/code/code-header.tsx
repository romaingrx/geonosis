import { SurfaceTitle } from "@geonosis/ui/components/heading";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import type { ReactNode } from "react";

interface CodeHeaderProps {
	title: string;
	/** What code this is. */
	facts?: ReactNode;
	/** The controls of the page. */
	children?: ReactNode;
}

export function CodeHeader({ title, facts, children }: CodeHeaderProps) {
	return (
		<header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3 md:px-6">
			<div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
				<SurfaceTitle size="page">
					<InlineMarkdown source={title} />
				</SurfaceTitle>
				{facts}
			</div>
			{children}
		</header>
	);
}
