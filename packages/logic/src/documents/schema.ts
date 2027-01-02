import { zGetVersionPath } from "@geonosis/api/zod";
import { z } from "zod";
import { numberInUrl } from "../lib/number-in-url";

export const versionNumberSchema = numberInUrl(zGetVersionPath.shape.number);

const inSearch = zGetVersionPath.shape.number.optional().catch(undefined);

/** The search of the page of one version. */
export const comparisonSearchSchema = z.object({ since: inSearch });

/** The search of the page of the newest version. */
export const restoreSearchSchema = z.object({ restore: inSearch });
