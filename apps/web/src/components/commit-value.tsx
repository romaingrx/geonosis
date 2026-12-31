import { CodeValue } from "@geonosis/ui/value";

const SHORT_HASH = 7;

export function CommitValue({ commit }: { commit: string }) {
	return <CodeValue value={commit.slice(0, SHORT_HASH)} />;
}
