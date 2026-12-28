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
