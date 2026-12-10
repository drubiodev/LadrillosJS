import { registerComponent } from "/dist/index.js";

const status = document.querySelector("#webmcp-status");
status.textContent = document.modelContext?.registerTool
  ? "WebMCP is available. The component registers its tools automatically."
  : "WebMCP is unavailable. The todo app still works normally.";

await registerComponent("todo-app", "./todo-app.html");
