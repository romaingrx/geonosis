import type { Signal } from "@geonosis/api/types";

/** The streams of signals that are open, as the server sees them. */
export function openSignals() {
	const streams = new Set<ReadableStreamDefaultController<Uint8Array>>();
	const write = (text: string) => {
		for (const stream of streams)
			stream.enqueue(new TextEncoder().encode(text));
	};
	return {
		get count() {
			return streams.size;
		},
		answer(): Response {
			let own: ReadableStreamDefaultController<Uint8Array>;
			const body = new ReadableStream<Uint8Array>({
				start(stream) {
					own = stream;
					streams.add(stream);
				},
				cancel: () => void streams.delete(own),
			});
			return new Response(body, {
				headers: { "content-type": "text/event-stream" },
			});
		},
		/** Also for a signal that only a newer server knows. */
		send: (signal: Signal | { kind: string }) =>
			write(`data: ${JSON.stringify(signal)}\n\n`),
		sendSignOfLife: () => write(":\n\n"),
		end: () => {
			for (const stream of streams) stream.close();
			streams.clear();
		},
	};
}
