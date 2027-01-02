import { isNotFoundError } from "@geonosis/logic/errors";
import { notFound } from "@tanstack/react-router";

/** Loads the records of a page. One that does not exist gives the page that
 *  says so. */
export async function orNotFound<T>(load: () => Promise<T>): Promise<T> {
	try {
		return await load();
	} catch (error) {
		if (isNotFoundError(error)) throw notFound();
		throw error;
	}
}
