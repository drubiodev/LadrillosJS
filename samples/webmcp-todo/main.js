import { registerComponent } from "/dist/index.js";

const status = document.querySelector("#webmcp-status");
try {
  const supported = typeof window.toolManager?.registerTool === "function" ||
    typeof document.modelContext?.registerTool === "function";
  status.textContent = supported
    ? "WebMCP is available. The component registers its tools automatically."
    : "WebMCP is unavailable. The todo app still works normally.";
} catch {
  status.textContent = "WebMCP access is restricted. The todo app still works normally.";
}

await registerComponent("todo-app", "./todo-app.html");
