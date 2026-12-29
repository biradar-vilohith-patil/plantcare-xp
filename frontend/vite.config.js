import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const template = fileURLToPath(new URL("./entry.html.template", import.meta.url));
const entry = fileURLToPath(new URL("./index.html", import.meta.url));

// index.html is generated from entry.html.template on startup and kept out of
// the repo, so that if this folder is ever nested inside another Vite project,
// the parent's `**/*.html` dependency scan never crawls this app's entry and
// fails on its imports. Dev URL: http://localhost:5173
export default defineConfig({
  plugins: [
    {
      name: "plantcare-html-entry",
      config() {
        writeFileSync(entry, readFileSync(template, "utf8"));
      },
    },
    react(),
  ],
  server: { port: 5173 },
});