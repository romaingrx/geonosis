import type { ReactNode } from "react";

/** The frame of every page. */
export function Page({ children }: { children: ReactNode }) {
	return <main className="mx-auto w-full max-w-4xl p-6">{children}</main>;
}
