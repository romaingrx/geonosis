import type { Client } from "@geonosis/api/client";
import { type Decision, issueCodeQueryOptions } from "@geonosis/logic/issues";
import { useQuery } from "@tanstack/react-query";
import { codeOf } from "./code-of";
import { PartList } from "./part-list";

interface AskedPartsProps {
	client: Client;
	issue: number;
	decision: Decision;
}

/** The parts that a question is about, with the size of each. Without an answer
 *  of GitHub the sizes are missing, and the page of the code says why. */
export function AskedParts({ client, issue, decision }: AskedPartsProps) {
	const { data } = useQuery({
		...issueCodeQueryOptions(client, issue, decision.id),
		enabled: codeOf(decision.subject).length > 0,
	});
	return <PartList decision={decision} code={data} />;
}
