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
	server: {
		// GitHub sends the browser back to this address only.
		host: "127.0.0.1",
		port: 5173,
		strictPort: true,
		proxy: {
			// The address of `just dev`. The server needs the one of the browser.
			"/api": { target: "http://127.0.0.1:4000", changeOrigin: false },
		},
	},
});
