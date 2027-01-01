import "./styles.css";
import { createClient } from "@geonosis/api/client";
import { activateLocale } from "@geonosis/i18n/activate";
import { resolveInitialLocale } from "@geonosis/i18n/detect";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { usePreferences } from "./features/preferences/store";
import { createQueryClient } from "./query-client";
import { createAppRouter } from "./router";

// oxlint-disable-next-line dom/no-element-search -- the root comes from index.html, before React runs.
const root = document.getElementById("app");
if (root === null) throw new Error("index.html has no #app element.");

const router = createAppRouter({
	client: createClient({ baseUrl: globalThis.location.origin }),
	queryClient: createQueryClient(),
});

// The first render already needs the messages.
await activateLocale(resolveInitialLocale(usePreferences.getState().locale));
createRoot(root).render(<App router={router} />);
