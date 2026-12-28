import { buildEntityMutation } from "@geonosis/logic/mutations";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

describe("buildEntityMutation", () => {
	it("returns the mutationFn unchanged", () => {
		const queryClient = new QueryClient();
		const mutationFn = vi.fn((vars: { id: string }) =>
			Promise.resolve(vars.id),
		);
		const entity = buildEntityMutation(queryClient, { mutationFn });
		expect(entity.mutationFn).toBe(mutationFn);
	});

	it("invalidates every key listed in `invalidateKeys` on success", () => {
		const queryClient = new QueryClient();
		const invalidateSpy = vi
			.spyOn(queryClient, "invalidateQueries")
			.mockImplementation(() => Promise.resolve());
		const entity = buildEntityMutation(queryClient, {
			mutationFn: () => Promise.resolve(undefined),
			invalidateKeys: [["issues"], ["actions", "list"]],
		});

		entity.onSuccess(undefined, undefined);

		expect(invalidateSpy).toHaveBeenCalledTimes(2);
		expect(invalidateSpy).toHaveBeenNthCalledWith(1, {
			queryKey: ["issues"],
		});
		expect(invalidateSpy).toHaveBeenNthCalledWith(2, {
			queryKey: ["actions", "list"],
		});
	});

	it("is a no-op on success when no invalidateKeys are provided", () => {
		const queryClient = new QueryClient();
		const invalidateSpy = vi
			.spyOn(queryClient, "invalidateQueries")
			.mockImplementation(() => Promise.resolve());
		const entity = buildEntityMutation(queryClient, {
			mutationFn: () => Promise.resolve(undefined),
		});

		entity.onSuccess(undefined, undefined);

		expect(invalidateSpy).not.toHaveBeenCalled();
	});

	it("runs cacheUpdate before invalidations on success", () => {
		const queryClient = new QueryClient();
		const calls: string[] = [];
		vi.spyOn(queryClient, "invalidateQueries").mockImplementation((filters) => {
			calls.push(`invalidate:${JSON.stringify(filters?.queryKey)}`);
			return Promise.resolve();
		});
		const cacheUpdate = vi.fn(
			(data: { id: string }, _vars: { id: string }, _qc: QueryClient) => {
				calls.push(`cacheUpdate:${data.id}`);
			},
		);

		const entity = buildEntityMutation<{ id: string }, { id: string }>(
			queryClient,
			{
				mutationFn: () => Promise.resolve({ id: "p-1" }),
				invalidateKeys: [["issues"]],
				cacheUpdate,
			},
		);

		entity.onSuccess({ id: "p-1" }, { id: "p-1" });

		expect(cacheUpdate).toHaveBeenCalledWith(
			{ id: "p-1" },
			{ id: "p-1" },
			queryClient,
		);
		// Cache update must precede invalidation — otherwise a list
		// refetch could race against the optimistic detail write and
		// briefly show stale data.
		expect(calls).toEqual(["cacheUpdate:p-1", 'invalidate:["issues"]']);
	});

	it("runs cacheUpdate even when no invalidateKeys are supplied", () => {
		const queryClient = new QueryClient();
		const invalidateSpy = vi
			.spyOn(queryClient, "invalidateQueries")
			.mockImplementation(() => Promise.resolve());
		const cacheUpdate = vi.fn();

		const entity = buildEntityMutation<{ id: string }, void>(queryClient, {
			mutationFn: () => Promise.resolve({ id: "p-2" }),
			cacheUpdate,
		});

		entity.onSuccess({ id: "p-2" }, undefined);

		expect(cacheUpdate).toHaveBeenCalledTimes(1);
		expect(invalidateSpy).not.toHaveBeenCalled();
	});
});
