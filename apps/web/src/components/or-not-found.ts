import { isNotFoundError } from "@geonosis/logic/errors";
import { notFound } from "@tanstack/react-router";

/** Loads the record of a page. One that does not exist gives the page that
 *  says so. */
export async function orNotFound(loading: Promise<unknown>): Promise<void> {
	try {
		await loading;
	} catch (error) {
		if (isNotFoundError(error)) throw notFound();
		throw error;
	}
}
