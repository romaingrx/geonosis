import type { FailedChecks } from "@geonosis/logic/issues";
import { MarkdownView } from "@geonosis/ui/components/markdown";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { useLingui } from "@lingui/react/macro";

interface FailedCheckProps {
	found: FailedChecks;
}

/** What the owner reads before saying who was wrong. */
export function FailedCheck({ found: { names, summary } }: FailedCheckProps) {
	const { t } = useLingui();
	return (
		<div
			className={cn(
				textVariants({ size: "body", leading: "prose" }),
				"flex flex-col gap-2 px-3 pt-1 pb-2 sm:pl-7.5",
			)}
		>
			{names.length === 0 ? null : (
				<ul aria-label={t`Failed checks`} className="list-disc pl-4">
					{names.map((name) => (
						<li key={name} className="wrap-break-word">
							{name}
						</li>
					))}
				</ul>
			)}
			{summary === null ? null : <MarkdownView source={summary} />}
		</div>
	);
}
