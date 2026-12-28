import { readSettings } from "./config.ts";
import { createState } from "./state.ts";

const settings = readSettings();
const state = createState(settings.state);

export const stateBucket = state.bucketName;
export const secretsKey = state.keyAlias;
