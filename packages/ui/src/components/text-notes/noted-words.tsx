import type { ReactNode } from "react";

/** Words that a note is about. */
export const NotedWords = ({ children }: { children?: ReactNode }) => (
	<mark className="rounded-sm bg-track text-inherit">{children}</mark>
);
