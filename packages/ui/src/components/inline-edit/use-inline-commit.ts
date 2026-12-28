import { useRef, useState } from "react";
import { extractErrorMessage } from "../../lib/errors";

export type InlineCommitResult = "saved" | "refused" | "busy";

/** A commit during a save returns `busy`, and the caller keeps its value.
 *  A refusal keeps its message in `error`. */
export function useInlineCommit(
	onSave: (next: string) => Promise<void>,
	validate?: (next: string) => string | undefined,
) {
	const [error, setError] = useState<string | undefined>(undefined);
	const [saving, setSaving] = useState(false);
	const savingRef = useRef(false);

	async function commit(next: string): Promise<InlineCommitResult> {
		if (savingRef.current) return "busy";
		const invalid = validate?.(next);
		if (invalid) {
			setError(invalid);
			return "refused";
		}
		savingRef.current = true;
		setSaving(true);
		let result: InlineCommitResult;
		try {
			await onSave(next);
			setError(undefined);
			result = "saved";
		} catch (error_) {
			setError(extractErrorMessage(error_));
			result = "refused";
		}
		savingRef.current = false;
		setSaving(false);
		return result;
	}

	return { error, setError, saving, commit };
}
