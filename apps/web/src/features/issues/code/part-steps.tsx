import type { PartCode } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { rowClass } from "@geonosis/ui/lib/row";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

interface PartStepsProps {
	parts: ReadonlyArray<PartCode>;
	current: PartCode;
}

/** The parts of a change, each with its page. A change with one part needs
 *  no choice. */
export function PartSteps({ parts, current }: PartStepsProps) {
	const { t } = useLingui();
	if (parts.length < 2) return null;
	return (
		<nav aria-label={t`Parts`}>
			<ol className="flex flex-col">
				{parts.map((part, index) => (
					<li key={`${part.difference.repo} ${part.difference.head}`}>
						<Link
							from="/issues/$number/code/$decision"
							search={{ part: index + 1 }}
							aria-current={part === current ? "page" : undefined}
							className={rowClass}
						>
							<span className="text-muted-foreground tabular-nums">
								{index + 1}
							</span>
							<span className="min-w-0 flex-1 wrap-break-word">
								{part.difference.title === null ? (
									part.difference.repo
								) : (
									<InlineMarkdown source={part.difference.title} />
								)}
							</span>
						</Link>
					</li>
				))}
			</ol>
		</nav>
	);
}
