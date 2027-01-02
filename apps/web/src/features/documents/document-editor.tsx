import { Button } from "@geonosis/ui/button";
import { SurfaceTitle } from "@geonosis/ui/components/heading";
import { ErrorText, SubmitButton, useConfirmDiscard } from "@geonosis/ui/forms";
import { DetailBody } from "@geonosis/ui/patterns/detail-layout";
import { useLingui } from "@lingui/react/macro";
import type { ComponentProps, ReactNode } from "react";
import { catalog } from "../../commands/catalog";
import { useDetailCommands } from "../../commands/use-detail-commands";
import { saveErrorText } from "../../components/save-error-text";
import { NewerVersion } from "./newer-version";
import type { NewVersionState } from "./use-new-version";

const SCOPE = catalog.scope("documents.edit", {
	namespace: "documents.edit",
	context: "entityDetail",
});

interface DocumentEditorProps {
	document: string;
	newest: number;
	state: NewVersionState;
	title: string;
	saveLabel: string;
	properties: ReactNode;
	/** What changed since the version that the person read. */
	comparison: ReactNode;
	/** What a save will cause. */
	notice: ReactNode;
	isDirty: boolean;
	onSubmit: ComponentProps<"form">["onSubmit"];
	onClose: () => void;
	/** The fields. */
	children: ReactNode;
}

/** Saves a document as a whole. The form of the fields is around it. */
export function DocumentEditor({
	document,
	newest,
	state: { isSent, isOutdated, error, followNewest },
	title,
	saveLabel,
	properties,
	comparison,
	notice,
	isDirty,
	onSubmit,
	onClose,
	children,
}: DocumentEditorProps) {
	const { t } = useLingui();
	const confirmDiscard = useConfirmDiscard();
	const cancel = async () => {
		if (!isDirty || (await confirmDiscard({}))) onClose();
	};
	useDetailCommands(SCOPE, { back: () => void cancel() });
	return (
		<DetailBody
			// The fields show the title of the document, so the page looks as it did.
			header={
				<SurfaceTitle size="page" className="sr-only">
					{title}
				</SurfaceTitle>
			}
			properties={properties}
		>
			{isOutdated ? (
				<NewerVersion
					document={document}
					number={newest}
					onContinue={followNewest}
				>
					{comparison}
				</NewerVersion>
			) : null}
			<form noValidate className="flex flex-col gap-6" onSubmit={onSubmit}>
				{children}
				{error === null || isOutdated ? null : (
					<ErrorText>{saveErrorText(error)}</ErrorText>
				)}
				<div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-background py-3">
					<SubmitButton pending={isSent} disabled={isOutdated}>
						{saveLabel}
					</SubmitButton>
					<Button
						type="button"
						variant="ghost"
						disabled={isSent}
						onClick={() => void cancel()}
					>
						{t`Cancel`}
					</Button>
					<output>{notice}</output>
				</div>
			</form>
		</DetailBody>
	);
}
