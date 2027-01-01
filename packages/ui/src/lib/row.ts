import { textVariants } from "./typography";
import { cn } from "./utils";

/** The look of a link or a button that fills a row of a plain list. The row of
 *  the current item has `aria-current`. */
export const rowClass = cn(
	textVariants(),
	"flex min-h-row w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-[current]:bg-accent",
);
