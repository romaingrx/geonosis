import { type Client, createClient } from "@geonosis/api/client";
import type { CodePiece, LiveCodePage } from "@geonosis/api/types";
import { runCodeQueryOptions } from "@geonosis/logic/runs";
import { createTestQueryClient } from "@geonosis/logic/testing";
import { expect, it } from "vitest";

const AT = "2027-01-02T06:00:00Z";
const RUN = "01a2c1ba-0000-7000-8000-0000000000a1";

const changed = (path: string, added = 1, repo = "ada/shop"): CodePiece => ({
	kind: "changed",
	at: AT,
	repo,
	file: { path, change: { kind: "modified" }, added, removed: 0, patch: null },
});
const restored = (path: string): CodePiece => ({
	kind: "restored",
	at: AT,
	repo: "ada/shop",
	path,
});

/** Answers with at most two pieces at once, and keeps the cursors it got. */
function serve(pieces: CodePiece[]) {
	const cursors: Array<string | null> = [];
	const fetch = (request: RequestInfo | URL) => {
		const url = request instanceof Request ? request.url : request;
		const cursor = new URL(url).searchParams.get("cursor");
		cursors.push(cursor);
		const start = Number(cursor);
		const items = pieces.slice(start, start + 2);
		const page: LiveCodePage = {
			items,
			next: String(start + items.length),
			is_current: true,
		};
		return Promise.resolve(Response.json(page));
	};
	const client: Client = createClient({
		baseUrl: "http://geonosis.test",
		fetch,
	});
	const queries = createTestQueryClient();
	const read = () =>
		queries.query({ ...runCodeQueryOptions(client, RUN), staleTime: 0 });
	return { cursors, read };
}

it("keeps the newest piece of each file, and drops a file that is back", async () => {
	const { read } = serve([
		changed("one", 1),
		changed("two"),
		changed("one", 5),
		changed("one", 7, "ada/docs"),
		restored("two"),
	]);
	const { files, isComplete } = await read();
	expect(files.map(({ repo, file }) => [repo, file.path, file.added])).toEqual([
		["ada/shop", "one", 5],
		["ada/docs", "one", 7],
	]);
	expect(isComplete).toBe(false);
});

it("asks only for what is new", async () => {
	const pieces = [changed("one"), changed("two"), changed("three")];
	const { cursors, read } = serve(pieces);
	const before = await read();
	expect(cursors).toEqual([null, "2", "3"]);
	pieces.push({ kind: "end" });
	const after = await read();
	expect(cursors.slice(3)).toEqual(["3", "4"]);
	expect(after.isComplete).toBe(true);
	// A file that did not change is not drawn again.
	expect(after.files[0]).toBe(before.files[0]);
});
