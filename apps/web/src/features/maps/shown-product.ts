interface MapPages {
	pages: ReadonlyArray<{ items: ReadonlyArray<{ product: string }> }>;
}

/** The product in the address, or else the first one that has a map. */
export const shownProduct = (
	asked: string | undefined,
	{ pages }: MapPages,
): string | undefined => asked ?? pages[0]?.items[0]?.product;
