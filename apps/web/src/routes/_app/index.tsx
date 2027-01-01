import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/")({
	staticData: { destination: null },
	beforeLoad: () => {
		throw redirect({ to: "/issues", replace: true });
	},
});
