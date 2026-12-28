import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { ERROR_CLASS } from "./form-field";

/** An error that belongs to no single field, such as an error on a list of fields. */
export function ErrorText({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<p role="alert" className={cn(ERROR_CLASS, className)}>
			{children}
		</p>
	);
}
