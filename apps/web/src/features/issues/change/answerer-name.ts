import type { Answerer } from "@geonosis/logic/issues";

export function answererName(by: Answerer): string {
	switch (by.kind) {
		case "person":
		case "geo":
			return by.login;
		case "run":
		case "core":
			return "Geonosis";
	}
}
