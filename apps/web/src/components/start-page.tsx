import { SurfaceTitle } from "@geonosis/ui/components/heading";
import type { ReactNode } from "react";
import { Mark } from "./mark";

/** A page without the frame, for who is not signed in. */
export function StartPage({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<main className="flex min-h-svh flex-col items-center justify-center gap-6 p-4">
			<title>{`${title} · Geonosis`}</title>
			<div className="flex flex-col items-center gap-4 [&>svg]:size-10">
				<Mark />
				<SurfaceTitle size="page">{title}</SurfaceTitle>
			</div>
			<div className="flex w-full max-w-xs flex-col gap-4">{children}</div>
		</main>
	);
}
