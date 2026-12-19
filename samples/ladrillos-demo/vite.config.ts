import { defineConfig } from "vite";
import path from "node:path";
import { readdirSync, readFileSync } from "node:fs";

export default defineConfig({
  // Lazy registrations fetch component HTML at runtime, including in preview.
  plugins: [
    {
      name: "demo-components",
      apply: "build",
      generateBundle() {
        const dir = path.join(__dirname, "components");
        for (const file of readdirSync(dir, { withFileTypes: true })) {
          if (!file.isFile() || !file.name.endsWith(".html")) continue;
          this.emitFile({
            type: "asset",
            fileName: `components/${file.name}`,
            source: readFileSync(path.join(dir, file.name)),
          });
        }
      },
    },
  ],
  resolve: {
    alias: {
      ladrillosjs: path.resolve(__dirname, "../../src"),
    },
    // Keeps symlinked workspace deps behaving predictably
    preserveSymlinks: true,
  },
  server: {
    // Allow importing files from the monorepo root (../../src)
    fs: {
      allow: [path.resolve(__dirname, "../..")],
    },
  },
});
