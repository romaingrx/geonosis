import type { PartCode } from "@geonosis/logic/issues";
import { DiffBrowser, type DiffLayout } from "@geonosis/ui/components/diff";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { GitHubLink } from "./github-link";

interface PartDiffProps {
	part: PartCode;
	layout: DiffLayout;
	/** Shown over the list of the files. */
	children: ReactNode;
}

/** The code of one part, with a link to GitHub for all that is missing here. */
export function PartDiff({
	part: { difference, files, is_whole: isWhole },
	layout,
	children,
}: PartDiffProps) {
	const link = <GitHubLink difference={difference} />;
	return (
		<>
			{isWhole ? null : (
				<output className={`${textVariants()} block border-b px-4 py-2`}>
					<Trans>
						This change is too large to show here. Some files are missing.
					</Trans>{" "}
					{link}
				</output>
			)}
			<DiffBrowser
				files={files}
				layout={layout}
				renderMissing={({ added, removed }) => (
					<span className={textVariants({ size: "caption", tone: "muted" })}>
						{added + removed > 0 ? (
							<Trans>Too large to show here.</Trans>
						) : (
							<Trans>No lines to show: not text, empty or only moved.</Trans>
						)}{" "}
						{link}
					</span>
				)}
			>
				{children}
			</DiffBrowser>
		</>
	);
}
