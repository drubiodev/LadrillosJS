---
name: ladrillosjs
description: Build, edit, debug, and review LadrillosJS applications and HTML components. Use for LadrillosJS APIs, registration, reactivity, bindings, directives, events, lifecycle, styling, external scripts and styles, WebMCP, lazy loading, Vite, TypeScript, migration, or Content Security Policy.
license: MIT
---

# LadrillosJS

LadrillosJS uses native custom elements and HTML templates with optional
scripts and styles. Preserve zero-build workflows and avoid adding runtime
dependencies unless the application requires them.

## Workflow

1. Inspect the application, its installed `ladrillosjs` version, registration
   code, component files, and existing scripts before changing anything.
2. Match the application's version and rendering mode. The examples and
   bundled guides are a v2 snapshot from the LadrillosJS repository, not a
   guarantee of compatibility with every v2 release. Check the installed
   package and its types for version-specific APIs; for v1, consult the
   [migration guide](references/17-migration-v1-to-v2.md).
3. Use the existing CDN, npm, or precompiled CSP setup. Before implementing,
   consult only the relevant sections of the bundled guides in the feature map
   below; search and read bounded ranges rather than entire guides when
   possible. Do not guess APIs or behavior. If the guides do not match the
   installed version, use version-matched documentation if available and report
   uncertainty.
4. Make the smallest change that fits the app, then run its relevant tests and
   build commands. If possible, exercise the component in a browser and check
   registration, rendering, interactions, and console errors. Report checks
   that could not be run. Avoid repeated searches and oversized tool output,
   but never omit validation or necessary context merely to save tokens.

## Components and registration

For v2, register a trusted component file under a custom-element name containing
a hyphen, then use that element in the page:

```js
import { registerComponent } from "ladrillosjs";

registerComponent("my-counter", "./components/counter.html");
```

```html
<my-counter></my-counter>
```

```html
<!-- components/counter.html -->
<p>Count: {count}</p>
<button onclick="count++">Increment</button>

<script>
  let count = 0;
</script>
```

Relative component paths resolve against the page URL. Ensure files are served
at those URLs; for example, a Vite app may put runtime-fetched components in
`public/`. Use a local web server rather than assuming `file://` fetches work.
Shadow DOM is enabled by default; preserve the app's existing choice when
styles or integration depend on it. See
[components](references/03-components.md)
and [Shadow DOM](references/14-shadow-dom.md).

## Organizing scripts and styles

Inline or separate scripts and styles are supported. Component `src` and
`href` resolve relative to the component HTML; JavaScript imports resolve
relative to their script. Static imports or exports require `type="module"`.
Do not use the `external` attribute for scripts that need component state,
refs, or event-bus helpers. For details and CSP script-root restrictions, see
[components](references/03-components.md) and
[Vite plugin](references/vite-plugin.md).

## Authoring v2 components

- Simple top-level component script declarations are reactive; use
  `{expression}` in markup and standard handlers such as `onclick="count++"`.
  Destructured declarations are not automatically tracked. Component
  attributes can override script defaults. Check the
  [components](references/03-components.md)
  and [reactivity](references/04-reactivity.md)
  guides for details.
- Use `<if condition="...">`, adjacent `<else-if>` / `<else>`, and
  `<for each="item in items" key="item.id">`. `<show condition="...">`
  toggles visibility without removing its children. The old `$if` and `$for`
  structural attributes are v1 syntax, not v2.
- Use `$bind="name"` for form state, `$ref="inputEl"` with
  `$refs.inputEl` for element references, and `$on:submit.prevent="save()"`
  for event modifiers. See the
  [directives reference](references/06-directives.md).
- For inputs inside loops, bind a property such as `$bind="todo.done"`, not
  the loop variable itself; use a stable `key` to preserve input identity.
- `$emit` and `$listen` provide cross-component communication; `$listen`
  returns an unsubscribe function. `$host` refers to the component element,
  and `ladrillos:ready` signals initialization.
- `<lazy>` and registration-time lazy strategies defer content; consult the
  lazy-loading guide before choosing a trigger. Shadow DOM is the default;
  slots, CSS custom properties, and `::part` support composition and theming.

## WebMCP

Read [WebMCP tools](references/23-webmcp.md) before implementing. This
experimental feature is in the 2.3.0-beta.1 source. Verify support in the
app's actual build. For production CDN URLs, pin the reviewed version and
keep its shared chunks available. Expose only actions the developer wants
agents to call.

- Use a documented top-level function in a processed component script.
  Preserve the JSDoc, include `@webmcp` and matching `@param` tags, and let
  LadrillosJS handle registration and cleanup. Mark writes with
  `@webmcpWrite`. Reserve `@webmcpReadOnly` for side-effect-free queries.
  Add `@webmcpUntrustedContent` for results containing user or external
  text, as in the [todo component](references/webmcp-todo.md).
- Validate ranges, sizes, object fields and ownership. Treat agent input as
  untrusted data. Enforce authorization on the server and require user
  confirmation in trusted UI for sensitive changes. Hints grant no access.
  Return minimal JSON and keep secrets out of results and errors.
- Prefer one parent tool with a stable item ID over one tool per list row.
  Check the UI with WebMCP disabled, then test discovery, valid and invalid
  calls, and disconnect cleanup. Discover suffixed names at runtime.

## Public API map

Check the installed version and entry point before using an API:

- Registration: `registerComponent`, `registerComponents`, `$use`.
  Batch registration returns `success`, `failed`, and `skipped`; inspect
  failures rather than assuming every component registered.
- State and communication: component variables and bindings, plus `$emit`
  and `$listen` for the event bus.
- Loading: `lazyOnVisible`, `lazyOnIdle`, `lazyOnInteraction`,
  `lazyOnMedia`, `lazyOnDelay`, and `loadLazyComponent`.
- Configuration and diagnostics: `configure`, `LadrillosError`, and
  `ErrorCode`; `clearComponentCache` and `invalidateComponentCache` manage
  component source caching, not registered custom elements.
- Entry points include `ladrillosjs`, `ladrillosjs/core`,
  `ladrillosjs/events`, `ladrillosjs/lazy`, `ladrillosjs/csp`, and
  `ladrillosjs/compiler`. They do not all export the same APIs. Consult
  [installation and exports](references/02-installation.md)
  and [TypeScript](references/18-typescript.md)
  before choosing imports or types.

## Feature and documentation map

Read only the guides relevant to the task; each is included in this skill.
Code examples in the guides are available offline, but links in those guides
to repository samples, templates, external packages, or websites may require
additional files or network access.

| Task | Reference |
| --- | --- |
| Start a project or choose CDN versus npm | [Quick start](references/01-quick-start.md), [installation and exports](references/02-installation.md) |
| Component structure, attributes, child components, scripts, external resources | [Components](references/03-components.md) |
| Reactive variables, objects, arrays, batching, transform limitations | [Reactivity](references/04-reactivity.md) |
| Text, expressions, attributes, classes, styles, escaping | [Template bindings](references/05-template-bindings.md) |
| Built-in elements and directive overview | [Directives](references/06-directives.md) |
| Conditional branches and visibility | [Conditionals](references/07-conditionals.md), [show](references/11-show.md) |
| Lists, keys, loops, and loop event handlers | [Loops](references/08-loops.md) |
| Forms and two-way binding | [Two-way binding](references/09-two-way-binding.md) |
| DOM access and third-party integrations | [Element references](references/10-refs.md) |
| Event handling, keyboard and mouse modifiers | [Event modifiers](references/20-event-modifiers.md) |
| Cross-component events and cleanup | [Event bus](references/12-event-bus.md) |
| Deferred content, registration, and loading strategies | [Lazy loading](references/13-lazy-loading.md) |
| Encapsulation, light DOM, slots, and styling | [Shadow DOM](references/14-shadow-dom.md) |
| Initialization, ready events, attribute updates, cleanup | [Lifecycle](references/15-lifecycle.md) |
| Runtime internals and framework contributions | [Architecture](references/16-architecture.md) |
| Upgrade existing v1 applications | [Migration from v1](references/17-migration-v1-to-v2.md) |
| Types, entry points, and module resolution | [TypeScript](references/18-typescript.md) |
| Tokens, variants, slots, and themeable components | [Design systems](references/19-design-system.md) |
| Error codes, development diagnostics, and error handlers | [Error handling](references/21-error-handling.md) |
| CSP, Trusted Types, and precompiled Vite components | [CSP and security](references/22-csp-and-security.md), [Vite plugin](references/vite-plugin.md) |
| WebMCP JSDoc tools, validation, browser support, and lifecycle | [WebMCP tools](references/23-webmcp.md) |

## Security and CSP

Component HTML is executable, trusted application code, not a sandbox. Never
construct a component template from untrusted input or register an untrusted
component. Keep user data in ordinary bindings rather than constructing
scripts, handlers, or markup from it.

The default runtime compiles component code in the browser and requires
`'unsafe-eval'` when a restrictive script CSP is applied. Do not silently
weaken an existing policy. For an eval-free Vite build, follow the
[CSP guide](references/22-csp-and-security.md). Use `ladrillosjs/csp`
consistently, literal registration paths, and the Vite plugin with
`strict: true`. Enable `dev: true` when testing under CSP during development.
Keep `componentScriptRoots` limited to reviewed source directories. Trusted
Types policies do not make untrusted components safe.
