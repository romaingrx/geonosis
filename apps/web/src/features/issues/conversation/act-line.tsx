import type { Act } from "@geonosis/logic/conversations";
import { StepObject } from "@geonosis/ui/components/conversation";
import { Trans } from "@lingui/react/macro";

interface ActLineProps {
	act: Act;
	isRunning: boolean;
}

/** What a tool did or does now, in one line. */
export function ActLine({ act, isRunning }: ActLineProps) {
	switch (act.kind) {
		case "ran": {
			const command = <StepObject>{act.command}</StepObject>;
			return isRunning ? (
				<Trans>Running {command}</Trans>
			) : (
				<Trans>Ran {command}</Trans>
			);
		}
		case "read": {
			const file = <StepObject>{act.path}</StepObject>;
			return isRunning ? (
				<Trans>Reading {file}</Trans>
			) : (
				<Trans>Read {file}</Trans>
			);
		}
		case "changed": {
			const file = <StepObject>{act.path}</StepObject>;
			return isRunning ? (
				<Trans>Changing {file}</Trans>
			) : (
				<Trans>Changed {file}</Trans>
			);
		}
		case "followed": {
			const skill = <StepObject>{act.skill}</StepObject>;
			return isRunning ? (
				<Trans>Following {skill}</Trans>
			) : (
				<Trans>Followed {skill}</Trans>
			);
		}
		case "used": {
			const tool = <StepObject>{act.tool}</StepObject>;
			return isRunning ? (
				<Trans>Using {tool}</Trans>
			) : (
				<Trans>Used {tool}</Trans>
			);
		}
		default:
			return act satisfies never;
	}
}
