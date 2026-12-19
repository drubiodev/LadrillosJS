// Keep the downloadable skill usable outside a repository checkout.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const references = root + "skills/ladrillosjs/references/";
const check = process.argv.includes("--check");
const read = (path) => readFileSync(root + path, "utf8");
const files = new Map();

for (const name of readdirSync(root + "docs").filter((name) => name.endsWith(".md")))
{
  const content = read("docs/" + name)
    .replaceAll("](../packages/vite-plugin/README.md", "](./vite-plugin.md")
    .replaceAll("](../samples/webmcp-todo)", "](./webmcp-todo.md)")
    .replace(/\]\(\.\.\/(samples\/|templates\/)?/g, (_, directory) =>
      "](https://github.com/drubiodev/LadrillosJS/" +
      (directory ? "tree/main/" + directory : "blob/main/"));
  files.set(name, content);
}
files.set("vite-plugin.md", read("packages/vite-plugin/README.md"));
files.set("webmcp-todo.md", [
  "# WebMCP todo component", "",
  "Register this component as `todo-app` using the [WebMCP guide](./23-webmcp.md).", "",
  "```html", read("samples/webmcp-todo/todo-app.html").trimEnd(), "```", "",
].join("\n"));

if (!check) mkdirSync(references, { recursive: true });
for (const name of readdirSync(references))
{
  if (name.endsWith(".md") && !files.has(name))
  {
    console.error(`Review orphaned skill reference ${name}. Its source may have moved.`);
    process.exitCode = 1;
  }
}
for (const [name, content] of files)
{
  const path = references + name;
  if (existsSync(path) && readFileSync(path, "utf8").replaceAll("\r\n", "\n") === content.replaceAll("\r\n", "\n")) continue;
  if (check)
  {
    console.error(`Missing or outdated skill reference ${name}. Run npm run sync:skill.`);
    process.exitCode = 1;
  }
  else writeFileSync(path, content);
}
