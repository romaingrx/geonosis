import {
	type FieldSuggestion,
	FieldSuggestions,
	Form,
	LabeledField,
} from "@geonosis/ui/forms";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm, useWatch } from "react-hook-form";
import { describe, expect, it } from "vitest";

interface Values {
	source: string | null;
	host: string | null;
	port: number;
}

type Filled = "host" | "port";

const FIELDS = ["host", "port"] as const;

const OVH: FieldSuggestion<Values, Filled> = {
	id: "ovh",
	label: "OVH",
	description: "smtp.ovh.net",
	values: { host: "smtp.ovh.net", port: 465 },
};
const GMAIL: FieldSuggestion<Values, Filled> = {
	id: "gmail",
	label: "Gmail",
	description: "smtp.gmail.com",
	values: { host: "smtp.gmail.com", port: 587 },
};

/** The `source` field picks the suggestions, as an address picks the
 *  servers of its domain. */
const BY_SOURCE: Record<
	string,
	ReadonlyArray<FieldSuggestion<Values, Filled>>
> = { one: [OVH], two: [OVH, GMAIL] };

const COPY = {
	filled: ({ label }: FieldSuggestion<Values, Filled>) => (
		<>Copied from {label}</>
	),
	offer: ({ label }: FieldSuggestion<Values, Filled>) => <>Use {label}?</>,
	several: "Several servers",
	pick: "Copy from",
};

function Probe() {
	const form = useForm<Values>({
		defaultValues: { source: null, host: null, port: 587 },
	});
	const source = useWatch({ control: form.control, name: "source" });
	const port = useWatch({ control: form.control, name: "port" });
	return (
		<Form {...form}>
			<LabeledField<Values> name="source" label="Source" />
			<FieldSuggestions<Values, Filled>
				fields={FIELDS}
				suggestions={BY_SOURCE[source ?? ""] ?? []}
				copy={COPY}
			/>
			<LabeledField<Values> name="host" label="Host" />
			<span data-testid="port">{port}</span>
		</Form>
	);
}

const host = () => screen.getByRole("textbox", { name: "Host" });

async function typeSource(value: string) {
	const user = userEvent.setup();
	const source = screen.getByRole("textbox", { name: "Source" });
	await user.clear(source);
	await user.type(source, value);
	return user;
}

async function pick(user: ReturnType<typeof userEvent.setup>, label: string) {
	await user.click(screen.getByRole("button", { name: "Copy from" }));
	await user.click(
		await screen.findByRole("menuitem", { name: new RegExp(`^${label}`) }),
	);
}

describe("FieldSuggestions", () => {
	it("shows nothing without a suggestion", () => {
		render(<Probe />);
		expect(screen.queryByRole("status")).not.toBeInTheDocument();
	});

	it("fills the fields from a single suggestion and names its source", async () => {
		render(<Probe />);
		await typeSource("one");

		expect(host()).toHaveValue("smtp.ovh.net");
		expect(screen.getByTestId("port")).toHaveTextContent("465");
		expect(screen.getByRole("status")).toHaveTextContent("Copied from OVH");
	});

	it("puts the defaults back on undo, then offers the suggestion again", async () => {
		render(<Probe />);
		const user = await typeSource("one");

		await user.click(screen.getByRole("button", { name: "Undo" }));
		expect(host()).toHaveValue("");
		expect(screen.getByTestId("port")).toHaveTextContent("587");

		await user.click(screen.getByRole("button", { name: "Use them" }));
		expect(host()).toHaveValue("smtp.ovh.net");
	});

	it("fills nothing when the user changed a field of the group", async () => {
		render(<Probe />);
		const user = userEvent.setup();
		await user.type(host(), "mail.example.com");
		await typeSource("one");

		expect(host()).toHaveValue("mail.example.com");
		expect(screen.getByTestId("port")).toHaveTextContent("587");
		expect(screen.getByRole("status")).toHaveTextContent("Use OVH?");
	});

	it("resets the filled fields when the suggestion goes away", async () => {
		render(<Probe />);
		await typeSource("one");
		await typeSource("none");

		expect(host()).toHaveValue("");
		expect(screen.getByTestId("port")).toHaveTextContent("587");
	});

	it("fills nothing from several suggestions until the user picks one", async () => {
		render(<Probe />);
		const user = await typeSource("two");
		expect(host()).toHaveValue("");
		expect(screen.getByRole("status")).toHaveTextContent("Several servers");

		await pick(user, "Gmail");

		expect(host()).toHaveValue("smtp.gmail.com");
		expect(screen.getByRole("status")).toHaveTextContent("Copied from Gmail");
	});

	it("keeps a pick when a single suggestion comes later", async () => {
		render(<Probe />);
		const user = await typeSource("two");
		await pick(user, "Gmail");
		await typeSource("one");

		expect(host()).toHaveValue("smtp.gmail.com");
	});
});
