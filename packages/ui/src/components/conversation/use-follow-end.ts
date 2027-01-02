import {
	type RefCallback,
	type UIEventHandler,
	useCallback,
	useRef,
	useState,
} from "react";

/** A browser can stop a part of a pixel before the end. */
const AT_END_PX = 8;

const isAtEnd = ({ scrollHeight, scrollTop, clientHeight }: HTMLElement) =>
	scrollHeight - scrollTop - clientHeight <= AT_END_PX;

/** Nothing is below, so there is no place to keep. */
const fits = ({ scrollHeight, clientHeight }: HTMLElement) =>
	scrollHeight <= clientHeight;

export interface FollowEnd {
	scroller: RefCallback<HTMLElement>;
	content: RefCallback<HTMLElement>;
	onScroll: UIEventHandler<HTMLElement>;
	/** False while there is more below. */
	isAtEnd: boolean;
	follow: () => void;
	/** Keeps the place, for a reader who opens something. */
	stay: () => void;
}

/** Keeps the end of a growing text in view, until the reader looks at something else. */
export function useFollowEnd(): FollowEnd {
	const element = useRef<HTMLElement>(null);
	const following = useRef(true);
	const lastTop = useRef(0);
	const toEnd = useCallback((scroller: HTMLElement) => {
		scroller.scrollTop = scroller.scrollHeight;
		lastTop.current = scroller.scrollTop;
	}, []);
	const [atEnd, setAtEnd] = useState(true);
	const observe = useCallback(
		(part: HTMLElement) => {
			const observer = new ResizeObserver(() => {
				if (!element.current) return;
				if (fits(element.current)) following.current = true;
				if (following.current) toEnd(element.current);
				setAtEnd(isAtEnd(element.current));
			});
			observer.observe(part);
			return () => observer.disconnect();
		},
		[toEnd],
	);
	const scroller = useCallback(
		(next: HTMLElement | null) => {
			element.current = next;
			if (!next) return;
			return observe(next);
		},
		[observe],
	);
	const content = useCallback(
		(next: HTMLElement | null) => {
			if (!next) return;
			return observe(next);
		},
		[observe],
	);
	return {
		scroller,
		content,
		onScroll: ({ currentTarget }) => {
			const end = isAtEnd(currentTarget);
			// The text can grow before the browser tells about the last scroll.
			if (end) following.current = true;
			else if (currentTarget.scrollTop < lastTop.current)
				following.current = false;
			lastTop.current = currentTarget.scrollTop;
			setAtEnd(end);
		},
		isAtEnd: atEnd,
		follow: () => {
			following.current = true;
			if (element.current) toEnd(element.current);
		},
		stay: () => {
			following.current = false;
		},
	};
}
