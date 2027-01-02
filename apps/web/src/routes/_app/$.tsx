import { createFileRoute } from "@tanstack/react-router";
import { NotFound } from "../../components/not-found";

/** Every other address. In the frame, so it also needs a sign-in. */
export const Route = createFileRoute("/_app/$")({
	staticData: { destination: null },
	component: NotFound,
});
