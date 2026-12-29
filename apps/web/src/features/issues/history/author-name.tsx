import type { Author } from "@geonosis/logic/issues";
import { Trans } from "@lingui/react/macro";

export function AuthorName({ author }: { author: Author }) {
	const name = <strong>{author.name}</strong>;
	if (author.kind === "person" || author.person === null) return name;
	return (
		<Trans>
			{name} for <strong>{author.person}</strong>
		</Trans>
	);
}
