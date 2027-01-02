import { SectionsSkeleton } from "@geonosis/ui/patterns/loading";
import { WindowDialog } from "@geonosis/ui/patterns/window-dialog";
import { useLingui } from "@lingui/react/macro";
import {
	type ErrorComponentProps,
	redirect,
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
	/** The changes go from old to new, so the newer version is the one on show. */
	beforeLoad: ({
		params: { version },
		search: { since },
	}: {
		params: { version: number };
		search: { since?: number | undefined };
	}) => {
		if (since === undefined || since <= version) return;
		throw redirect({
			to: ".",
			params: (params) => ({ ...params, version: since }),
			search: { since: version },
			replace: true,
		});
	},
	pendingComponent: LoadingWindow,
	errorComponent: ({ error }: ErrorComponentProps) => (
		<LoadError error={error} frame={BareWindow} />
	),
	notFoundComponent: () => <NotFound frame={BareWindow} />,
};
