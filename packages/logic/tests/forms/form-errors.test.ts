import { routeValidationIssues } from "@geonosis/logic/forms";
import { describe, expect, it } from "vitest";

/**
 * `applyValidationErrorsToForm` is tested at the form level via the
 * consuming packages' `<*Form>` component tests (e.g.
 * `packages/auth/tests/components/forms/login-form.test.tsx`) which
 * use the `<Probe>` + `user-event` pattern — react-hook-form's
 * `formState` is a Proxy that doesn't update inside a bare
 * `renderHook` call without a rendered subscriber, so a unit test of
 * `setError` mid-hook produces stale results.
 *
 * The pure routing logic is extracted into `routeValidationIssues` so
 * the param/alias/combine/rootKey matrix can be asserted directly
 * without touching react-hook-form at all.
 */
describe("routeValidationIssues", () => {
	it("returns empty when issues is empty", () => {
		expect(routeValidationIssues([], new Set(["email", "password"]))).toEqual(
			[],
		);
	});

	it("routes param-tagged issues onto matching form fields by default", () => {
		const routed = routeValidationIssues(
			[
				{ code: "invalid", message: "Email is taken.", param: "email" },
				{
					code: "too_short",
					message: "Password too short.",
					param: "password",
				},
			],
			new Set(["email", "username", "password"]),
		);
		expect(routed).toEqual([
			{ field: "email", type: "invalid", message: "Email is taken." },
			{ field: "password", type: "too_short", message: "Password too short." },
		]);
	});

	it("falls back to root.serverError for unparam'd issues", () => {
		const routed = routeValidationIssues(
			[{ code: "service_down", message: "Try again later." }],
			new Set(["email"]),
		);
		expect(routed).toEqual([
			{
				field: "root.serverError",
				type: "service_down",
				message: "Try again later.",
			},
		]);
	});

	it("aliases server params onto consumer-defined form fields", () => {
		const routed = routeValidationIssues(
			[
				{
					code: "invalid",
					message: "Enter a valid email address.",
					param: "email",
				},
			],
			new Set(["identifier", "password"]),
			{ aliases: { email: "identifier", username: "identifier" } },
		);
		expect(routed).toEqual([
			{
				field: "identifier",
				type: "invalid",
				message: "Enter a valid email address.",
			},
		]);
	});

	it("collapses every issue into root.serverError when combine is true", () => {
		const routed = routeValidationIssues(
			[
				{
					code: "username_password_mismatch",
					message:
						"The username and/or password you specified are not correct.",
					param: "password",
				},
			],
			new Set(["identifier", "password"]),
			{ combine: true },
		);
		expect(routed).toEqual([
			{
				field: "root.serverError",
				type: "username_password_mismatch",
				message: "The username and/or password you specified are not correct.",
			},
		]);
	});

	it("joins multiple combined issues into one root message", () => {
		const routed = routeValidationIssues(
			[
				{ code: "a", message: "First." },
				{ code: "b", message: "Second.", param: "email" },
			],
			new Set(["identifier"]),
			{ combine: true },
		);
		expect(routed).toEqual([
			{
				field: "root.serverError",
				type: "a",
				message: "First. Second.",
			},
		]);
	});

	it("joins the issues that land on one field into one message", () => {
		const routed = routeValidationIssues(
			[
				{
					code: "invalid",
					message: "The template is gone.",
					param: "template",
				},
				{ code: "invalid", message: "Too long.", param: "document" },
				{ code: "invalid", message: "The party left.", param: "recipient" },
			],
			new Set(["document"]),
			{
				aliases: {
					template: "root.serverError",
					recipient: "root.serverError",
				},
			},
		);
		expect(routed).toEqual([
			{
				field: "root.serverError",
				type: "invalid",
				message: "The template is gone. The party left.",
			},
			{ field: "document", type: "invalid", message: "Too long." },
		]);
	});

	it("falls back to root.serverError when param does not match any field", () => {
		const routed = routeValidationIssues(
			[{ code: "invalid", message: "Bad something.", param: "phone_number" }],
			new Set(["email", "username", "password"]),
		);
		expect(routed).toEqual([
			{
				field: "root.serverError",
				type: "invalid",
				message: "Bad something.",
			},
		]);
	});

	it("routes a nested param onto its longest known path", () => {
		const routed = routeValidationIssues(
			[
				{ code: "invalid", message: "Bad text.", param: "body.content.0.text" },
				{ code: "blank", message: "Name it.", param: "variables.1.label" },
			],
			new Set(["body", "variables", "variables.1.label"]),
		);
		expect(routed).toEqual([
			{ field: "body", type: "invalid", message: "Bad text." },
			{ field: "variables.1.label", type: "blank", message: "Name it." },
		]);
	});

	it("routes to a custom rootKey when provided", () => {
		const routed = routeValidationIssues(
			[{ code: "rate_limited", message: "Slow down." }],
			new Set(["email"]),
			{ rootKey: "root.rateLimitError" },
		);
		expect(routed).toEqual([
			{
				field: "root.rateLimitError",
				type: "rate_limited",
				message: "Slow down.",
			},
		]);
	});

	it("honors rootKey in combine mode", () => {
		const routed = routeValidationIssues(
			[
				{ code: "a", message: "First.", param: "email" },
				{ code: "b", message: "Second." },
			],
			new Set(["email"]),
			{ combine: true, rootKey: "root.formError" },
		);
		expect(routed).toEqual([
			{
				field: "root.formError",
				type: "a",
				message: "First. Second.",
			},
		]);
	});
});
