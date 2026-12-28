import type { CommandId } from "../commands/types";

/** Brands a literal id for a command that only a test registers. */
export function testCommandId(value: string): CommandId {
	return value as CommandId;
}
