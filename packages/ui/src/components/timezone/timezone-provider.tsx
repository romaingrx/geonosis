import { createContext, type ReactNode, useContext, useMemo } from "react";
import { parseTimeFormat, type TimeFormat } from "../../lib/date";
import { resolveTimeZone, type TimeZone } from "../../lib/timezone";

interface TimeZoneContextValue {
	timeZone: TimeZone | undefined;
	timeFormat: TimeFormat | null;
}

const TimeZoneContext = createContext<TimeZoneContextValue | null>(null);

export interface TimeZoneProviderProps {
	children: ReactNode;
	timeZone?: TimeZone | null;
	timeFormat?: TimeFormat | null;
}

export function TimeZoneProvider({
	children,
	timeZone,
	timeFormat,
}: TimeZoneProviderProps) {
	const resolvedTimeZone = resolveTimeZone(timeZone);
	const resolvedTimeFormat = parseTimeFormat(timeFormat);
	const value = useMemo<TimeZoneContextValue>(
		() => ({
			timeZone: resolvedTimeZone,
			timeFormat: resolvedTimeFormat,
		}),
		[resolvedTimeZone, resolvedTimeFormat],
	);

	return (
		<TimeZoneContext.Provider value={value}>
			{children}
		</TimeZoneContext.Provider>
	);
}

export function useTimeZone(): TimeZone | undefined {
	return useTimeZoneContext().timeZone;
}

export function useTimeFormat(): TimeFormat | null {
	return useTimeZoneContext().timeFormat;
}

export function useTimeZoneContext(): TimeZoneContextValue {
	const value = useContext(TimeZoneContext);
	if (value) return value;
	return {
		timeZone: resolveTimeZone(null),
		timeFormat: null,
	};
}
