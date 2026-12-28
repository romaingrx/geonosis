import { defineConfig } from "@hey-api/openapi-ts";
import { clientConfig } from "./client-config";

export default defineConfig(clientConfig("openapi.json", "src/generated"));
