import { useState } from "react";
import { DEFAULT_SEARCH_DEBOUNCE_MS } from "../../constants";
import { useDebouncedMirror } from "../../hooks/use-debounced-mirror";

/**
 * The text of a search input. It reports the text to *onQueryChange* after
 * a short pause, or at once without a caller. `waiting` is true while the
 * shown text is not reported yet, so the rows of the caller belong to an
 * older text.
 */
export function useSearchQuery(
	onQueryChange: ((query: string) => void) | undefined,
) {
	const [reported, setReported] = useState("");
	const query = useDebouncedMirror({
		source: "",
		onChange: (next) => {
			setReported(next);
			onQueryChange?.(next);
		},
		delay: onQueryChange ? DEFAULT_SEARCH_DEBOUNCE_MS : 0,
	});
	return { query, waiting: query.value !== reported };
}
