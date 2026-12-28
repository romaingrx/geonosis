import { useEffect, useMemo } from "react";

/**
 * Each of `blobs` with its object URL. The hook revokes the URLs when `blobs`
 * changes or the component unmounts. Pass a stable array: each new array
 * makes new URLs.
 */
export function useObjectUrls<T extends Blob>(
	blobs: readonly T[],
): ReadonlyArray<{ blob: T; url: string }> {
	const entries = useMemo(
		() => blobs.map((blob) => ({ blob, url: URL.createObjectURL(blob) })),
		[blobs],
	);
	useEffect(
		() => () => {
			for (const { url } of entries) URL.revokeObjectURL(url);
		},
		[entries],
	);
	return entries;
}

/** The object URL of `blob`, revoked when `blob` changes or on unmount. */
export function useObjectUrl(blob: Blob): string {
	const url = useMemo(() => URL.createObjectURL(blob), [blob]);
	useEffect(() => () => URL.revokeObjectURL(url), [url]);
	return url;
}
