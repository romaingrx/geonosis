import type { ReactNode } from "react";

interface PageProps {
	/** The text of the browser tab. */
	title: string;
	children: ReactNode;
}

/** The frame of every page. `index.html` has no title, because a browser shows
 *  only the first one. */
export function Page({ title, children }: PageProps) {
	return (
		<main className="mx-auto w-full max-w-4xl p-6">
			<title>{`${title} · Geonosis`}</title>
			{children}
		</main>
	);
}
