import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    // Premier lancement sans cache (CI) : charger Next dans un test peut dépasser les 5 s par défaut.
    testTimeout: 20_000,
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
  },
});
