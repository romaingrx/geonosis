/**
 * Type-safe dispatcher over a discriminated event union.
 *
 * ``on(kind, handler)`` registers a handler for one kind literal; the
 * generic narrows ``handler``'s event argument to the matching variant.
 * Events whose ``kind`` has no registered handler are silently
 * dropped — so the server can roll out new event kinds ahead of
 * client updates without breaking existing surfaces.
 *
 * Transport-agnostic: works for SSE, WebSockets, or any other
 * ordered-event source.
 */

/**
 * Storage shape that preserves each handler's narrowed event type under
 * its kind literal — ``on()`` can assign without a cast, and the
 * discriminator-keyed lookup in ``dispatch()`` stays type-safe so the
 * only remaining assertion is the runtime narrowing (``event.kind ⇒
 * matching variant``) which TypeScript cannot express statically.
 */
type DispatcherHandlers<E extends { kind: string }> = Partial<{
	[K in E["kind"]]: (event: Extract<E, { kind: K }>) => void;
}>;

export class EventDispatcher<E extends { kind: string }> {
	private readonly handlers: DispatcherHandlers<E> = {};

	on<K extends E["kind"]>(
		kind: K,
		handler: (event: Extract<E, { kind: K }>) => void,
	): this {
		this.handlers[kind] = handler;
		return this;
	}

	dispatch(event: E): void {
		const kind = event.kind as E["kind"];
		const handler = this.handlers[kind];
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `event.kind` picks the handler of its own variant, which TypeScript cannot pair.
		handler?.(event as Extract<E, { kind: typeof kind }>);
	}

	hasHandler(kind: E["kind"]): boolean {
		return kind in this.handlers;
	}
}
