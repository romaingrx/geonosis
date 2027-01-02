import { SectionsSkeleton } from "@geonosis/ui/patterns/loading";
import { WindowDialog } from "@geonosis/ui/patterns/window-dialog";
import { useLingui } from "@lingui/react/macro";
import {
	type ErrorComponentProps,
	useNavigate,
	useParentMatches,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LoadError } from "../../components/load-error";
import { NotFound } from "../../components/not-found";

/** The window without a version. The page of the document stays behind it. */
function BareWindow({ children }: { children: ReactNode }) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const page = useParentMatches({
		select: (matches) => matches.at(-1)?.pathname,
	});
	return (
		<WindowDialog
			title={t`History`}
			onClose={() => void navigate({ to: page ?? "/" })}
		>
			{children}
		</WindowDialog>
	);
}

function LoadingWindow() {
	const { t } = useLingui();
	return (
		<BareWindow>
			<output className="sr-only">{t`Loading`}</output>
			<SectionsSkeleton sections={3} />
		</BareWindow>
	);
}

/** For a route whose component is a `VersionWindow`. */
export const VERSION_ROUTE = {
	pendingComponent: LoadingWindow,
	errorComponent: ({ error }: ErrorComponentProps) => (
		<LoadError error={error} frame={BareWindow} />
	),
	notFoundComponent: () => <NotFound frame={BareWindow} />,
};
