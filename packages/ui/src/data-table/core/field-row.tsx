import { useIsMobile } from "../../hooks/use-mobile";
import { type FieldRowProps, ListFieldRow } from "./data-list-row";
import { PhoneFieldRow } from "./phone-row";

/**
 * One record as a row, built from the `list` slots of `fields`: one
 * line on a wide screen, two lines on a phone. A card renders the fields
 * that it picks with it. A field with the place `detail` stands beside the
 * title in a list and under it in a card.
 */
export function FieldRow<TData>(props: FieldRowProps<TData>) {
	const Row = useIsMobile() ? PhoneFieldRow : ListFieldRow;
	return <Row {...props} />;
}
