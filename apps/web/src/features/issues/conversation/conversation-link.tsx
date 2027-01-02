import { getRouteApi, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

const page = getRouteApi("/_app/issues/$number");

interface ConversationLinkProps {
	/** The run whose conversation it opens, beside the issue. */
	run: string;
	children: ReactNode;
}

export function ConversationLink({ run, children }: ConversationLinkProps) {
	const { number } = page.useParams();
	return (
		<Link
			to="/issues/$number"
			params={{ number }}
			search={{ run }}
			resetScroll={false}
			className="block min-w-0 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
		>
			{children}
		</Link>
	);
}
