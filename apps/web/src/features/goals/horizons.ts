import type { Horizon } from "@geonosis/logic/goals";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const HORIZONS: Readonly<Record<Horizon, MessageDescriptor>> = {
	now: msg`Now`,
	next: msg`Next`,
	later: msg`Later`,
};
