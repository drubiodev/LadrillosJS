# WebMCP tools

The 2.3.0-beta.1 source includes experimental WebMCP support. Check your
installed version before using it. To expose a component function to browser
agents, add JSDoc to a top-level declaration.

```html
<script>
  let items = [];

  /**
   * Adds an item to the list.
   * @webmcp add_item
   * @webmcpWrite
   * @param {string} text - Item label, up to 200 characters.
   * @returns {object} The new item count.
   */
  function addItem(text) {
    if (typeof text !== "string" || text.length > 200 || !text.trim()) {
      throw new Error("Enter an item label of 1 to 200 characters.");
    }
    items = [...items, { text: text.trim() }];
    return { count: items.length };
  }
</script>
```

LadrillosJS reads the comments, creates an input schema and registers the
function when the component is ready. No separate registration file is needed.
The same function can still be called by the component's UI. This works with
runtime-loaded and CSP-precompiled components.

The annotated function can also be in a separate component script loaded with
`<script src="./tools.js"></script>`. Do not add the `external` attribute:
that loads the script as-is rather than processing it as component code. If
the file contains static imports or exports, use
`<script type="module" src="./tools.js"></script>`. Preserve the JSDoc comments
until LadrillosJS reads the script, and follow the Vite plugin's trusted script
directory restrictions for precompiled builds.

Use a secure context (HTTPS or localhost). LadrillosJS checks for
[`window.toolManager.registerTool` in the WebMCP draft](https://webmachinelearning.github.io/webmcp/#dom-toolmanager-registertool)
first, then `document.modelContext.registerTool` in Chrome implementations.
If neither is available, the UI continues to work. Browser settings and
the page's `tools` permissions policy may restrict availability.
See [Chrome's WebMCP documentation](https://developer.chrome.com/docs/ai/webmcp)
for current browser availability and testing requirements. For a local
LadrillosJS example, see the [WebMCP todo sample](../samples/webmcp-todo).

WebMCP makes selected page functions available to compatible browser agents; it
does not install an AI model or create a backend MCP server. The coding-agent
skill is separate and helps agents write LadrillosJS code.

## JSDoc syntax

- Write a description before the tags and add `@webmcp tool_name`. Omitting the
  name uses the function name. Names may contain letters, digits, `_`, `-` and
  `.`, up to 100 characters.
- Use a top-level `function` or `async function` declaration with simple
  positional parameter names. Arrow functions, destructured parameters, rest
  parameters, and default expressions in the function signature are not
  supported for tools.
- Document every parameter with `@param {type} name - Description`. Supported
  types are `string`, `number`, `integer`, `boolean`, and `object`, plus arrays
  such as `string[]`. An `object` accepts arbitrary object properties; document
  and validate its structure inside the function.
- Mark a parameter optional with `@param {string} [name] - Description`.
  An omitted optional argument is passed as `undefined`.
- Add `@webmcpReadOnly` only when the function reads data without changing
  application or UI state. Add `@webmcpWrite` for a function that changes state.
  These produce `annotations.readOnlyHint: true` and `false`, respectively.
  Use at most one of these tags, without arguments. Without either tag,
  WebMCP defaults to potentially mutating.
- Add `@webmcpUntrustedContent` when results include user-written or
  third-party content. This sets `annotations.untrustedContentHint` to
  `true` even for a read-only query. Hints grant no permissions. Unknown,
  repeated or conflicting WebMCP hints prevent registration of that tool.
- `@returns` documents the result. LadrillosJS does not infer or enforce
  return types. The draft API receives an unrestricted JSON schema (`{}`)
  in `naturalLanguageProperties.outputSchema`.

Input values are checked against the supported types before the function is
called. The function must still validate domain constraints and reject invalid
requests. It should return a JSON-serializable result or throw a useful error.
Malformed or unsupported annotations and registration failures are reported
through LadrillosJS's error handler and console. The ESM build loads the scanner
on demand when a script contains `@webmcp` and a registration API is available.
The single-file CDN build includes the scanner. Both builds cache the parsed
definitions and immutable input schemas per component class.

For safety, if a slash expression cannot be distinguished reliably from a
regular expression while scanning the source, LadrillosJS reports an error and
does not scan the remaining annotations in that script. Put annotated functions
before the expression or move it to another script.

## Instances and lifecycle

Every component instance gets a stable-for-that-instance numeric suffix. For
example, two instances may register `add_item__1` and `add_item__2`, each
operating on its own component state. The suffix is not persistent across page
loads and should not be hard-coded. Tools are removed when their component is
disconnected and registered again if it reconnects.
Registration is asynchronous. `ladrillos:ready` signals component initialization
and can fire before tools are discoverable. Disconnecting prevents new calls.
An already cancelled invocation is rejected when the browser supplies its
signal. Handle cancellation of work already in progress in application code.

For repeated lists, expose one tool on the parent and accept a stable item
ID. Annotating every row registers a separate set of tools for every row.

## Security checklist

- Expose only actions users should be able to delegate. Keep descriptions
  static and treat arguments and returned user content as untrusted data.
  Never turn either into component source, executable code, or agent instructions.
- Bound text lengths, list sizes and result counts. Validate nested object
  keys and values explicitly. Resolve IDs against the current user's records.
- Enforce authorization on the server for each request. Require confirmation
  in trusted UI for sensitive or irreversible changes. A tool argument like
  `confirmed: true` cannot establish user consent.
- Return only the fields needed for the action. Keep credentials, private
  records and internal errors out of results, including read-only tools.
- Test invalid input, denied actions, disconnect and reconnect, and normal
  UI behavior with WebMCP disabled. See
  [Chrome's secure tools guide](https://developer.chrome.com/docs/ai/webmcp/secure-tools).
