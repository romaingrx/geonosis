import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
	staticData: { destination: null },
	beforeLoad: () => {
		throw redirect({ to: "/issues", replace: true });
	},
});
