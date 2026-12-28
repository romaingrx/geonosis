import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { DownloadIcon } from "../../icons";
import { Button } from "../../ui/button";
import { Text } from "../text";

interface FileFallbackProps {
	url: string;
	name: string;
	/** An error announces itself to a screen reader. */
	role?: "alert";
	/** Why the app does not show the file. */
	children: ReactNode;
}

/** Takes the place of a file that the app cannot show, with a download. */
export function FileFallback({ url, name, role, children }: FileFallbackProps) {
	return (
		<div
			role={role}
			className="flex size-full flex-col items-center justify-center gap-4 p-4 text-center"
		>
			<Text as="p" tone="muted">
				{children}
			</Text>
			<Button
				variant="outline"
				render={
					<a href={url} download={name}>
						<DownloadIcon />
						{t`Download`}
					</a>
				}
			/>
		</div>
	);
}

interface FileOpenFailureProps {
	url: string;
	name: string;
}

/** Takes the place of a file that did not open. */
export function FileOpenFailure({ url, name }: FileOpenFailureProps) {
	return (
		<FileFallback url={url} name={name} role="alert">
			{t`Could not open this document.`}
		</FileFallback>
	);
}
