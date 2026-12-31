import type { DecisionSubject, RepoDifference } from "@geonosis/logic/issues";
import { ExternalIcon } from "@geonosis/ui/icons";
import { inlineLinkClass, textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans } from "@lingui/react/macro";

/** What a merge changes in each repo, on GitHub. */
export function CodeLinks({ subject }: { subject: DecisionSubject }) {
	if (subject.kind !== "merge" || subject.code.length === 0) return null;
	return (
		<div className="flex flex-col items-start gap-2 pointer-coarse:gap-6">
			{subject.code.map((difference) => (
				<a
					key={difference.repo}
					href={compareUrl(difference)}
					target="_blank"
					rel="noopener noreferrer"
					className={cn(
						textVariants(),
						inlineLinkClass,
						"touch-hit-area relative inline-flex max-w-full items-center gap-1 underline",
					)}
				>
					<span className="min-w-0 wrap-break-word">
						<Trans>Changes in {difference.repo}</Trans>
					</span>{" "}
					<ExternalIcon aria-hidden className="size-3.5 shrink-0" />
					<span className="sr-only">
						<Trans>(opens a new tab)</Trans>
					</span>
				</a>
			))}
		</div>
	);
}

function compareUrl({ repo, base, head }: RepoDifference): string {
	return `https://github.com/${repo}/compare/${base}...${head}`;
}
