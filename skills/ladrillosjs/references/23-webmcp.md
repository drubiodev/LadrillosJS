# WebMCP tools

LadrillosJS can expose opted-in component functions to browser agents through
the experimental WebMCP API. Add JSDoc to a top-level function in a component:

```html
<script>
  let items = [];

  /**
   * Adds an item to the list.
   * @webmcp add_item
   * @param {string} text - The item to add.
   * @returns {object} The added item.
   */
  function addItem(text) {
    if (!text.trim()) throw new Error("Item text is required.");
    const item = { text };
    items = [...items, item];
    return item;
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

WebMCP is experimental and browser support may change. In browsers without
`document.modelContext.registerTool`, the component continues to work normally.
For local Chrome testing, see the [WebMCP todo sample](../samples/webmcp-todo).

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
- Add `@webmcpReadOnly` only when the function has no side effects. This is a
  hint to agents, not an access-control mechanism.
- `@returns` remains useful documentation but does not generate an output
  schema.

Input values are checked against the supported types before the function is
called. The function must still validate domain constraints and reject invalid
requests. It should return a JSON-serializable result or throw a useful error.
Malformed or unsupported annotations and registration failures are reported
through LadrillosJS's error handler and console, rather than silently exposing an
incorrect tool. Annotation parsing is loaded only when the component opts in and
the browser provides WebMCP.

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
Disconnecting prevents new calls but does not cancel a function that is already
running; handle cancellation and authorization in the function when needed.

Only annotate actions you intend to expose to agents. Browser tools run with the
page's privileges: enforce authorization and ask for user confirmation before
sensitive or irreversible actions. Do not rely on annotations or input schemas
as security boundaries.
