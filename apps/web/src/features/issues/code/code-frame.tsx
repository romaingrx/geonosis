import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Page } from "../../../components/page";

interface CodeFrameProps {
	/** The text of the browser tab. */
	title: string;
	/** The number of the issue that the code is for. */
	issue: number;
	children: ReactNode;
}

/** The frame of every page that shows the code of an issue. */
export function CodeFrame({ title, issue, children }: CodeFrameProps) {
	const { t } = useLingui();
	return (
		<Page
			title={title}
			parent={
				<Link to="/issues/$number" params={{ number: issue }}>
					#{issue}
				</Link>
			}
			place={t`Code`}
			width="fill"
		>
			{children}
		</Page>
	);
}
