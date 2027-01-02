import type { Session } from "../session";

export function makeSession(fields: Partial<Session> = {}): Session {
	return { login: "ada", way: "github", ...fields };
}
