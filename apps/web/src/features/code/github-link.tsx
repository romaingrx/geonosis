import type { PartDifference } from "@geonosis/logic/issues";
import { ExternalIcon } from "@geonosis/ui/icons";
import { inlineLinkClass } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans } from "@lingui/react/macro";

/** Opens the same difference on GitHub. */
export function GitHubLink({
	difference: { repo, base, head },
}: {
	difference: PartDifference;
}) {
	return (
		<a
			href={`https://github.com/${repo}/compare/${base}...${head}`}
			target="_blank"
			rel="noopener noreferrer"
			className={cn(
				inlineLinkClass,
				"touch-hit-area relative inline-flex shrink-0 items-center gap-0.5 underline",
			)}
		>
			<Trans>Open on GitHub</Trans>
			<ExternalIcon aria-hidden className="size-3.5" />
			<span className="sr-only">
				<Trans>(opens a new tab)</Trans>
			</span>
		</a>
	);
}
