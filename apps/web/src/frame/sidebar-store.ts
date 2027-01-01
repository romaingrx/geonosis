import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

const savedSidebar = z
	.object({ isOpen: z.boolean(), width: z.string() })
	.partial()
	.catch({});

interface SidebarState {
	isOpen: boolean;
	/** Unset until a person drags the edge. */
	width?: string;
	setOpen: (isOpen: boolean) => void;
	setWidth: (width: string) => void;
}

/** The sidebar as a person left it in this browser. */
export const useSidebarStore = create<SidebarState>()(
	persist(
		(set) => ({
			isOpen: true,
			setOpen: (isOpen) => set({ isOpen }),
			setWidth: (width) => set({ width }),
		}),
		{
			name: "geonosis.sidebar",
			merge: (saved, current) => ({ ...current, ...savedSidebar.parse(saved) }),
		},
	),
);
