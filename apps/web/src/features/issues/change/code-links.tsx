import type { DecisionSubject, PartDifference } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { ExternalIcon } from "@geonosis/ui/icons";
import { inlineLinkClass, textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans } from "@lingui/react/macro";
import { codeOf } from "./code-of";

/** What a merge changes, on GitHub: its parts in the order in which they land. */
export function CodeLinks({ subject }: { subject: DecisionSubject }) {
	const code = codeOf(subject);
	const [first, ...others] = code;
	if (first === undefined) return null;
	if (others.length === 0) return <CodeLink part={first} />;
	return (
		<ol className="flex list-decimal flex-col gap-2 pl-5 pointer-coarse:gap-6">
			{code.map((part) => (
				<li key={`${part.repo} ${part.head}`} className={textVariants()}>
					<CodeLink part={part} />
				</li>
			))}
		</ol>
	);
}

function CodeLink({ part }: { part: PartDifference }) {
	return (
		<a
			href={compareUrl(part)}
			target="_blank"
			rel="noopener noreferrer"
			className={cn(
				textVariants(),
				inlineLinkClass,
				"touch-hit-area relative inline-flex max-w-full items-center gap-1 underline",
			)}
		>
			<span className="min-w-0 wrap-break-word">
				{part.title === null ? (
					<Trans>Changes in {part.repo}</Trans>
				) : (
					<>
						{part.repo}: <InlineMarkdown source={part.title} />
					</>
				)}
			</span>{" "}
			<ExternalIcon aria-hidden className="size-3.5 shrink-0" />
			<span className="sr-only">
				<Trans>(opens a new tab)</Trans>
			</span>
		</a>
	);
}

function compareUrl({ repo, base, head }: PartDifference): string {
	return `https://github.com/${repo}/compare/${base}...${head}`;
}
