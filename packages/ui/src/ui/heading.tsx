import {
	type ComponentProps,
	createContext,
	type ReactNode,
	useContext,
	useMemo,
} from "react";
import {
	type HeadingSize,
	headingVariants,
	type Tone,
} from "../lib/typography";
import { cn } from "../lib/utils";

type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

const LEVELS: ReadonlyArray<HeadingLevel> = [1, 2, 3, 4, 5, 6];

interface Outline {
	/** The rank of the title of the surface: a page or an overlay. */
	title: HeadingLevel;
	/** The rank of a heading at this place. */
	level: HeadingLevel;
}

/** The page title is the one `h1`, so a page body starts at `2`. */
const OutlineContext = createContext<Outline>({ title: 1, level: 2 });

/** An overlay title ranks under the page title, so the body starts at `3`. */
const OVERLAY_OUTLINE: Outline = { title: 2, level: 3 };

export interface HeadingProps extends ComponentProps<"h2"> {
	/** The look. The rank comes from the nesting, never from a prop. */
	size: HeadingSize;
	tone?: Tone;
}

export function Heading({ size, tone, className, ...props }: HeadingProps) {
	const Tag = `h${useHeadingLevel()}` as const;
	return (
		<Tag
			data-slot="heading"
			className={cn(headingVariants({ size, tone }), className)}
			{...props}
		/>
	);
}

/** The rank of a heading at this place. */
export const useHeadingLevel = () => useContext(OutlineContext).level;

/** Ranks the headings of `children` one level under the heading before
 *  them. Use it for the body of a container that has a title. */
export function HeadingSection({ children }: { children: ReactNode }) {
	const outline = useContext(OutlineContext);
	const level = LEVELS[outline.level];
	if (level === undefined) {
		throw new Error(`The outline is deeper than h${LEVELS.length}.`);
	}
	const value = useMemo(() => ({ ...outline, level }), [outline, level]);
	return (
		<OutlineContext.Provider value={value}>{children}</OutlineContext.Provider>
	);
}

/** The title element of the surface. An overlay passes it to the `render`
 *  prop of its Base UI title, so the outline sets that rank too. */
export function SurfaceTitleElement(props: ComponentProps<"h2">) {
	const Tag = `h${useContext(OutlineContext).title}` as const;
	return <Tag {...props} />;
}

/** The title of the surface: the `h1` of a page, or the `h2` of a dialog
 *  or a sheet, whatever the nesting. */
export function SurfaceTitle({
	size,
	tone,
	className,
	...props
}: HeadingProps) {
	return (
		<SurfaceTitleElement
			data-slot="heading"
			className={cn(headingVariants({ size, tone }), className)}
			{...props}
		/>
	);
}

/** Starts the outline of an overlay body, whatever the level that opens
 *  the overlay. */
export function OverlayOutline({ children }: { children: ReactNode }) {
	return (
		<OutlineContext.Provider value={OVERLAY_OUTLINE}>
			{children}
		</OutlineContext.Provider>
	);
}
