# WebMCP Todo

A small todo app that exposes its component functions as WebMCP tools using
JSDoc. LadrillosJS creates the schemas and registers the tools automatically;
there is no separate bridge file. The app keeps its state in memory.

## Run

From the repository root:

```sh
npm run dev:mcp
```

This builds the current framework and serves the sample. Open
<http://127.0.0.1:8146/>. The todo form works in ordinary browsers.

To try WebMCP, enable `chrome://flags/#enable-webmcp-testing` in a compatible
Chrome version and relaunch. The page reports whether WebMCP is available.
WebMCP is experimental, and its API and browser support may change.

In Chrome DevTools, try:

```js
const tools = await document.modelContext.getTools();
tools.map(({ name }) => name);

const add = tools.find(({ name }) => name.startsWith("add_todo__"));
await document.modelContext.executeTool(add, { text: "Buy milk" });

const list = tools.find(({ name }) => name.startsWith("list_todos__"));
await document.modelContext.executeTool(list, {});

const complete = tools.find(({ name }) => name.startsWith("complete_todo__"));
await document.modelContext.executeTool(complete, { id: 1 });
```

The same state is used by the form and the tools, so tool calls update the UI.
You can also inspect or invoke the tools with a WebMCP-compatible browser agent
or Chrome DevTools' WebMCP panel.

Each instance gets a unique numeric suffix, such as `add_todo__1`, so tools
from multiple components do not collide. See [WebMCP documentation](../../docs/23-webmcp.md)
for the supported JSDoc syntax and lifecycle.

The sample uses `@webmcpWrite` for mutations and `@webmcpReadOnly` for the
query. The fourth tool, `say_hi`, also uses `@webmcpWrite` because it logs to
the browser console. These are advisory hints; agents and browsers decide how
to display and use them.
