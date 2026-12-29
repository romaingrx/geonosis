import type { ComponentProps } from "react";
import { cn } from "../lib/utils";
import { NoValue } from "./no-value";

interface ProseValueProps extends Omit<ComponentProps<"p">, "children"> {
	text: string | null | undefined;
}

export function ProseValue({ text, className, ...props }: ProseValueProps) {
	if (!text) return <NoValue className={className} {...props} />;
	return (
		<p
			className={cn("wrap-break-word whitespace-pre-wrap", className)}
			{...props}
		>
			{text}
		</p>
	);
}
