import { zGetRunCodePath } from "@geonosis/api/zod";

export const runIdSchema = zGetRunCodePath.shape.id;
