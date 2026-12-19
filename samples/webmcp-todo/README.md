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

After registration, try these calls in a browser with tool discovery enabled.
Use a fresh page with one todo component.

```js
const tools = await document.modelContext.getTools();
tools.map(({ name }) => name);
const invoke = (tool, args) => typeof tool.execute === "function"
  ? tool.execute(args)
  : document.modelContext.executeTool(tool, args);

const add = tools.find(({ name }) => name.startsWith("add_todo__"));
await invoke(add, { text: "Buy milk" });

const list = tools.find(({ name }) => name.startsWith("list_todos__"));
await invoke(list, {});

const complete = tools.find(({ name }) => name.startsWith("complete_todo__"));
await invoke(complete, { id: 1 });
```

The same state is used by the form and the tools, so tool calls update the UI.
You can also inspect or invoke the tools with a WebMCP-compatible browser agent
or Chrome DevTools' WebMCP panel.

Each instance gets a unique numeric suffix, such as `add_todo__1`, so tools
from multiple components do not collide. See [WebMCP documentation](../../docs/23-webmcp.md)
for the supported JSDoc syntax and lifecycle.

The sample uses `@webmcpWrite` for mutations and `@webmcpReadOnly` for the
query. All three tools returning user-written todo text use
`@webmcpUntrustedContent` so agents can identify untrusted results.
The fourth tool, `say_hi`, uses `@webmcpWrite` because it logs to the
browser console. These hints are advisory.
