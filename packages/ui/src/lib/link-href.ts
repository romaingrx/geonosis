const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/** Whether a link can open: a web or a mail link, never `javascript:`.
 *  `URL.canParse` is not in Safari 16.4, a target of the build. */
export function isAllowedHref(href: string): boolean {
	try {
		return LINK_PROTOCOLS.has(new URL(href).protocol);
	} catch {
		return false;
	}
}

/**
 * Keeps the links of a document inside its sandboxed frame. A web or mail
 * link opens in a new tab. A link to a place in the document scrolls the
 * frame to it: the frame cannot follow `#name` itself, because the frame
 * resolves it against the URL of the app, and the policy of the app
 * refuses another base. Any other link loses its target. A tab that the
 * frame opens escapes its sandbox, so a `javascript:` link would run in the
 * app.
 */
export function confineLinks(pages: HTMLElement): void {
	for (const link of pages.querySelectorAll("a[href]")) {
		const href = link.getAttribute("href") ?? "";
		if (href.startsWith("#")) {
			link.addEventListener("click", (event) => {
				event.preventDefault();
				pages.ownerDocument.getElementById(href.slice(1))?.scrollIntoView();
			});
		} else if (isAllowedHref(href)) {
			link.setAttribute("target", "_blank");
			link.setAttribute("rel", "noopener noreferrer");
		} else {
			link.removeAttribute("href");
		}
	}
}
