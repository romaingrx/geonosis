import { createAlert } from "./alert.ts";
import { createBackup } from "./backup.ts";
import { readSettings } from "./config.ts";
import { createGithubRules } from "./github.ts";
import { createMachine } from "./machine.ts";
import { createNetwork } from "./network.ts";

const settings = readSettings();

const network = createNetwork(settings.network);
const machine = createMachine(settings.machine, {
	...settings.network,
	...network,
});
const backup = createBackup(settings.backup, machine.roleName);
const alert = createAlert(settings.alert, machine.roleName);
createGithubRules(settings.github);

export const instanceId = machine.instanceId;
export const dataVolumeId = machine.dataVolumeId;
export const backupBucket = backup.bucketName;
export const pingNamespace = alert.namespace;
export const pingMetric = alert.metricName;
