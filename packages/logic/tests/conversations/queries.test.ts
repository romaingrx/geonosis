import { createClient } from "@geonosis/api/client";
import type { AtifPage, AtifRecord } from "@geonosis/api/types";
import { QueryObserver } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { conversationQueryOptions } from "../../src/conversations";
import {
	atifRecords,
	createTestQueryClient,
	errorResponse,
} from "../../src/testing";

const RUN = "01900000-0000-7000-8000-000000000001";
const END: AtifRecord = {
	type: "extension",
	extension: {
		namespace: "https://github.com/romaingrx/geonosis",
		data: { kind: "end" },
	},
};

/** A server with one page for each cursor. It has nothing new after the last one. */
function setup(pages: Map<string, AtifPage>) {
	const asked: string[] = [];
	const fetch = vi.fn((input: Request | URL | string) => {
		const url = new URL(input instanceof Request ? input.url : input);
		const cursor = url.searchParams.get("cursor") ?? "first";
		asked.push(cursor);
		const page = pages.get(cursor);
		return Promise.resolve(
			page ? Response.json(page) : errorResponse("invalid_request"),
		);
	});
	const client = createClient({ baseUrl: "http://geonosis.test", fetch });
	const options = conversationQueryOptions(client, RUN);
	const queries = createTestQueryClient();
	const observer = new QueryObserver(queries, options);
	return {
		asked,
		load: async () => (await observer.refetch()).data,
		shown: () => queries.getQueryData(options.queryKey)?.records,
	};
}

const page = (next: string, ...items: AtifRecord[]): AtifPage => ({
	items,
	next,
	is_current: true,
});

it("loads every page, and then only what is new", async () => {
	const run = atifRecords();
	const [first, second, third] = [
		run.words("1"),
		run.words("2"),
		run.words("3"),
	];
	const pages = new Map([
		["first", page("a", first)],
		["a", page("b", second)],
		["b", page("b")],
	]);
	const { asked, load } = setup(pages);

	expect(await load()).toMatchObject({
		records: [first, second],
		isComplete: false,
	});
	expect(asked).toEqual(["first", "a", "b"]);

	pages.set("b", page("c", third, END)).set("c", page("c"));
	expect(await load()).toMatchObject({
		records: [first, second, third, END],
		isComplete: true,
	});

	expect(asked).toEqual(["first", "a", "b", "b", "c"]);
});

it("starts again when core put the records in other places", async () => {
	const run = atifRecords();
	const [before, after] = [run.words("before"), run.words("after")];
	const pages = new Map([
		["first", page("old", before)],
		["old", page("old")],
	]);
	const { load } = setup(pages);
	expect((await load())?.records).toEqual([before]);

	pages.delete("old");
	pages.set("first", page("new", after)).set("new", page("new"));

	expect((await load())?.records).toEqual([after]);
});

it("shows the pages that came before one that fails", async () => {
	const first = atifRecords().words("1");
	const { load, shown } = setup(new Map([["first", page("lost", first)]]));

	await load();

	expect(shown()).toEqual([first]);
});
