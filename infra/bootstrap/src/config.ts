import { z } from "zod";
import { awsSettings, bucketName, readConfig } from "../../shared/settings.ts";
import type { StateSettings } from "./state.ts";

export function readSettings(): { state: StateSettings } {
	const { "geonosis-bootstrap": own } = readConfig({
		aws: awsSettings,
		"geonosis-bootstrap": z.object({ stateBucket: bucketName }),
	});
	return { state: { bucketName: own.stateBucket } };
}
