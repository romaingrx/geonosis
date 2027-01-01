import type { Topic } from "@geonosis/api/types";

/** The server holds the same rule. */
export function needsReason(topic: Topic, option: string): boolean {
	switch (topic) {
		case "goal":
		case "map_change":
		case "merge":
		case "access":
		case "trust":
			return option !== "yes";
		case "question":
		case "failed_check":
		case "pause":
			return true;
	}
}
