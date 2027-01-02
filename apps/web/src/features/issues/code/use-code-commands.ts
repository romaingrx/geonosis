import { useNavigate } from "@tanstack/react-router";
import { catalog } from "../../../commands/catalog";
import { useDetailCommands } from "../../../commands/use-detail-commands";

const SCOPE = catalog.scope("issues.code", {
	namespace: "issues.code",
	context: "entityDetail",
});

/** The commands of each page with code. */
export function useCodeCommands(issue: number): void {
	const navigate = useNavigate();
	useDetailCommands(SCOPE, {
		back: () =>
			void navigate({ to: "/issues/$number", params: { number: issue } }),
	});
}
