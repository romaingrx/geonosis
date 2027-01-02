import { useLingui } from "@lingui/react/macro";
import type { ComponentProps, ReactNode } from "react";
import { Page } from "./page";

interface PendingPageProps extends Pick<ComponentProps<typeof Page>, "width"> {
	/** The shape of the page that comes. */
	children: ReactNode;
}

/** In the place of a page until its data is there. */
export function PendingPage({ width, children }: PendingPageProps) {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width={width}>
			<output className="sr-only">{title}</output>
			{children}
		</Page>
	);
}
