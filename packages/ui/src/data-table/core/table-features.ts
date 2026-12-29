import {
	columnPinningFeature,
	columnSizingFeature,
	columnVisibilityFeature,
	metaHelper,
	rowPaginationFeature,
	rowSortingFeature,
	tableFeatures,
} from "@tanstack/react-table";

/**
 * Presentation rules carried on each column definition's `meta`.
 * `rowActions` (the per-row context-menu callback) is generic over the
 * consumer's row shape, so it cannot live here — it keeps the ambient
 * `TableMeta` merge in `data-table/table-meta.ts`.
 */
interface DataTableColumnMeta {
	align?: "left" | "right" | "center";
	headerClassName?: string;
	cellClassName?: string;
	/** Default `true`. Set `false` for `flex-wrap` chip lists or a
	 *  cell whose interactive control's focus ring must escape it. */
	truncate?: boolean;
	/** Default `true`. Set `false` for a cell that holds its own control:
	 *  the row link lies over the cell and takes the click. */
	rowLink?: boolean;
	/** Mirror of ``TableFieldDef.width`` — ``columnSizingFeature``
	 *  mutates ``columnDef.size`` to a default of 150, so the renderer
	 *  reads this to tell "user set it" from that default. */
	userWidth?: number;
	/**
	 * Skeleton dimensions for the loading row. The default
	 * `<Skeleton>` bar is `1.25rem` tall; mirror taller content
	 * (media cells, avatars) by setting this so the row's
	 * intrinsic height matches its loaded shape and the swap doesn't
	 * jump.
	 */
	skeletonHeight?: number | string;
	skeletonWidth?: number | string;
}

/**
 * The one feature set every Geonosis table registers. Server-driven
 * lists sort, paginate, filter, and facet on the server, so no
 * client-side row model is registered.
 */
export const dataTableFeatures = tableFeatures({
	columnPinningFeature,
	columnSizingFeature,
	columnVisibilityFeature,
	rowPaginationFeature,
	rowSortingFeature,
	columnMeta: metaHelper<DataTableColumnMeta>(),
});

export type DataTableFeatures = typeof dataTableFeatures;
