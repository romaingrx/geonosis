import { createContext, type ReactNode, use, useId } from "react";
import { Deleted, Inserted } from "../changes";
import { type Change, INSERTED } from "./diff-words";

const Scope = createContext("");

/** Two texts on a page number their changes on their own. */
export function ChangeScope({ children }: { children: ReactNode }) {
	const id = useId();
	return <Scope value={id}>{children}</Scope>;
}

interface ScopedChangeProps {
	kind: Change;
	number: unknown;
	children?: ReactNode;
}

export function ScopedChange({ kind, number, children }: ScopedChangeProps) {
	const change = `${use(Scope)}${String(number)}`;
	const Words = kind === INSERTED ? Inserted : Deleted;
	return <Words change={change}>{children}</Words>;
}
