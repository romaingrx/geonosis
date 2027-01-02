interface Place {
	pathname: string;
	search: object;
}

/** A version opens over the page of its document. */
const VERSION = /(?:\/description)?\/versions\/[^/]+$/;

/** Another version in the editor is another page. */
const pageOf = ({ pathname, search }: Place) =>
	[
		pathname.replace(VERSION, ""),
		"restore" in search ? search.restore : "",
	].join(" ");

/** Whether a page stays, while a window opens over it or a panel beside it. */
export const isSamePage = (one: Place, other: Place): boolean =>
	pageOf(one) === pageOf(other);
