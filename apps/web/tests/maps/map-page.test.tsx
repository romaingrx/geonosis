import { handleGetMap, handleListMaps } from "@geonosis/api/msw";
import type { ProductMap } from "@geonosis/logic/maps";
import { errorResponse } from "@geonosis/logic/testing";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { setupApp } from "../app";

const { server, openApp } = setupApp();
const viewport = setupViewport();

const SHOP: ProductMap = {
	product: "shop",
	commit: "07d3d138e31274711e08c69b2a93ff632ed9cb4d",
	saved_at: "2026-12-29T10:00:00Z",
	shape: {
		parts: [
			{
				id: "checkout",
				purpose: "Takes an order to the payment",
				owner: "ada",
				uses: ["stock"],
				calls: ["stripe"],
				promises: [
					{ id: "once", text: "Paid at most once", check: "paid_once" },
					{ id: "total", text: "The total is right", check: null },
				],
			},
			{
				id: "stock",
				purpose: "Knows what is left",
				owner: "grace",
				uses: [],
				calls: [],
				promises: [],
			},
		],
		systems: [{ id: "stripe", purpose: "Takes the payments" }],
	},
};

function answer(...items: ProductMap[]) {
	const listed = items.map(({ product, saved_at }) => ({ product, saved_at }));
	return [
		handleListMaps({ body: { items: listed, next: null } }),
		handleGetMap(({ params }) => {
			const map = items.find((one) => one.product === params.product);
			return map ? HttpResponse.json(map) : errorResponse("map_not_found");
		}),
	];
}

const facts = () => screen.getByRole("complementary", { name: "Part" });

describe("the page of the map", () => {
	it("shows what a part does, uses and promises", async () => {
		server.use(...answer(SHOP));
		const { container, router } = openApp("/map");
		await userEvent.click(
			await screen.findByRole("button", { name: "checkout" }),
		);
		expect(
			within(facts()).getByRole("heading", { name: "checkout" }),
		).toBeVisible();
		expect(facts()).toHaveTextContent("Takes an order to the payment");
		expect(
			screen.getByRole("navigation", { name: "Breadcrumb" }),
		).toHaveTextContent(/^Mapshop$/);
		expect(facts()).toHaveTextContent("paid_once");
		expect(facts()).toHaveTextContent("The total is rightNo test guards it");
		expect(router.state.location.search).toEqual({
			product: "shop",
			part: "checkout",
		});
		await expectNoAxeViolations(container);
	});

	it("opens a part without a new request", async () => {
		server.use(...answer(SHOP));
		openApp("/map");
		const box = await screen.findByRole("button", { name: "checkout" });
		server.use(handleGetMap(() => HttpResponse.error()));
		await userEvent.click(box);
		expect(facts()).toHaveTextContent("Takes an order to the payment");
	});

	it("goes to a part that another one uses", async () => {
		server.use(...answer(SHOP));
		openApp("/map?part=checkout");
		await screen.findByRole("heading", { name: "checkout" });
		await userEvent.click(
			within(facts()).getByRole("button", { name: "stripe" }),
		);
		expect(facts()).toHaveTextContent("Takes the payments");
		expect(screen.getByRole("heading", { name: "stripe" })).toHaveFocus();
		expect(
			within(facts()).getByRole("button", { name: "checkout" }),
		).toBeVisible();
	});

	it("keeps the focus in the sheet of a phone", async () => {
		viewport.setMobile();
		server.use(...answer(SHOP));
		openApp("/map?part=checkout");
		const sheet = await screen.findByRole("dialog", { name: "checkout" });
		await userEvent.click(
			within(sheet).getByRole("button", { name: "stripe" }),
		);
		expect(screen.getByRole("region", { name: "stripe" })).toHaveFocus();
	});

	it("closes the part on Escape", async () => {
		server.use(...answer(SHOP));
		openApp("/map?part=checkout");
		await screen.findByRole("heading", { name: "checkout" });
		await userEvent.keyboard("{Escape}");
		expect(screen.queryByRole("heading", { name: "checkout" })).toBeNull();
		expect(screen.getByRole("button", { name: "checkout" })).toHaveFocus();
	});

	it("opens the map of the product in the address", async () => {
		server.use(...answer(SHOP, { ...SHOP, product: "tools" }));
		openApp("/map?product=tools");
		expect(
			await screen.findByRole("combobox", { name: "Product" }),
		).toHaveTextContent("tools");
	});

	it("never shows another product than the one in the address", async () => {
		server.use(...answer(SHOP));
		openApp("/map?product=tools&part=checkout");
		expect(await screen.findByText("No map of tools")).toBeVisible();
		expect(screen.queryByRole("button", { name: "checkout" })).toBeNull();
		expect(screen.getByRole("combobox", { name: "Product" })).toBeVisible();
	});

	it("says how to save the first map", async () => {
		server.use(...answer());
		openApp("/map");
		expect(await screen.findByText("No map yet")).toBeVisible();
	});

	it("says that more products did not load, and keeps the map", async () => {
		const { product, saved_at } = SHOP;
		const items = [product, "tools"].map((name) => ({
			product: name,
			saved_at,
		}));
		server.use(
			handleListMaps({ body: { items, next: "older" } }),
			...answer(SHOP),
		);
		openApp("/map");
		const more = await screen.findByRole("button", { name: "Load more" });
		server.use(handleListMaps(() => errorResponse("internal")));
		await userEvent.click(more);
		expect(await screen.findByRole("button", { name: "Retry" })).toBeVisible();
		expect(screen.getByRole("combobox", { name: "Product" })).toBeVisible();
	});

	it("offers to load again after a failure", async () => {
		server.use(handleListMaps(() => errorResponse("internal")));
		openApp("/map");
		const retry = await screen.findByRole("button", { name: "Retry" });
		server.use(...answer(SHOP));
		await userEvent.click(retry);
		expect(
			await screen.findByRole("button", { name: "checkout" }),
		).toBeVisible();
	});
});
