import {
	commandSpec,
	type Scope,
	useActivateScope,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { catalog, type DetailContexts } from "./catalog";

export function useDetailCommands(
	scope: Scope<DetailContexts>,
	{ back }: { back: () => void },
): void {
	useActivateScope(scope);
	useRegisterCommands(scope, [
		commandSpec(scope, catalog.commands.entityDetail.back, { run: back }),
	]);
}
