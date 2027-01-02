import { useState } from "react";

/** Which turns are open. Every turn starts folded, also one that comes later. */
export function useOpenTurns() {
	const [areAllOpen, setAllOpen] = useState(false);
	const [others, setOthers] = useState<ReadonlySet<string>>(new Set());
	const isOpen = (turn: string) => areAllOpen !== others.has(turn);
	return {
		isOpen,
		areAllOpen,
		toggleAll: () => {
			setAllOpen(!areAllOpen);
			setOthers(new Set());
		},
		setOpen: (turn: string, open: boolean) => {
			setOthers((before) => {
				const after = new Set(before);
				if (open === areAllOpen) after.delete(turn);
				else after.add(turn);
				return after;
			});
		},
	};
}
