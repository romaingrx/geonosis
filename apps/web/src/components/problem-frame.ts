import type { ComponentType, ReactNode } from "react";

export interface ProblemFrame {
	/** What holds the message. A page, unless it opens over one. */
	frame?: ComponentType<{ title: string; children: ReactNode }>;
}
