import type { ComponentType, ReactNode } from "react";
import { Page } from "./page";

interface FrameProps {
	title: string;
	children: ReactNode;
}

export interface ProblemFrame {
	/** What holds the message. A page, unless it opens over one. */
	frame?: ComponentType<FrameProps>;
}

/** The page that says why there is no other one. */
export const ProblemPage = ({ title, children }: FrameProps) => (
	<Page title={title} width="narrow">
		{children}
	</Page>
);
