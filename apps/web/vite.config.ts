import { frontendPlugins } from "@geonosis/vitest-config";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		tailwindcss(),
		tanstackRouter({ target: "react", autoCodeSplitting: true }),
		react(),
		...frontendPlugins(),
	],
	// The address of `just dev`.
	server: { proxy: { "/api": "http://127.0.0.1:4000" } },
});
