import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

export const marker = (words: string) =>
	screen.findByRole("button", { name: new RegExp(`comments? on “${words}”$`) });

/** Opens the thread on some words from its marker. */
export async function openThread(words: string) {
	await userEvent.click(await marker(words));
	return within(await screen.findByRole("dialog"));
}

/** Shows the threads that the text does not show. */
export const showHidden = async (name: string | RegExp) =>
	userEvent.click(await screen.findByRole("button", { name }));
