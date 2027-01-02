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
function ProblemWindow({ children }: { children: ReactNode }) {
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

/** For a route whose component is a `VersionWindow`. */
export const VERSION_PROBLEMS = {
	errorComponent: ({ error }: ErrorComponentProps) => (
		<LoadError error={error} frame={ProblemWindow} />
	),
	notFoundComponent: () => <NotFound frame={ProblemWindow} />,
};
