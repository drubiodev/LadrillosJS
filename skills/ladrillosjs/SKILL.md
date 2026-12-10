---
name: ladrillosjs
description: Build, edit, debug, and review LadrillosJS applications and HTML components. Use for LadrillosJS APIs, registration, reactivity, bindings, directives, events, lifecycle, styling, external scripts and styles, WebMCP, lazy loading, Vite, TypeScript, migration, or Content Security Policy.
license: MIT
---

# LadrillosJS

LadrillosJS is a web component framework whose components use HTML templates
with optional scripts and styles, either inline or in separate files. It is not
React, Vue, or Svelte: use the project's existing LadrillosJS patterns rather
than inventing JSX, hooks, or another framework's directives.

## Workflow

1. Inspect the application, its installed `ladrillosjs` version, registration
   code, component files, and existing scripts before changing anything.
2. Match the application's version and rendering mode. The examples and
   bundled guides are a v2 snapshot from the LadrillosJS repository, not a
   guarantee of compatibility with every v2 release. Check the installed
   package and its types for version-specific APIs; for v1, consult the
   [migration guide](references/17-migration-v1-to-v2.md).
3. Use the existing CDN, npm, or precompiled CSP setup. Read the relevant
   bundled guides in the feature map below before implementing a feature; do
   not guess API signatures or behavior. They are available offline with the
   installed skill. If they do not match the installed version, use
   version-matched documentation if available and report uncertainty.
4. Make the smallest change that fits the app, then run its relevant tests and
   build commands. If possible, exercise the component in a browser and check
   registration, rendering, interactions, and console errors. Report checks
   that could not be run.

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

Inline scripts and styles are convenient for small components; for larger
components, prefer separate files when that improves maintainability and fits
the project. A component can reference its own reactive code and CSS:

```html
<link rel="stylesheet" href="./styles/counter.css" />
<p>Count: {count}</p>
<button onclick="increment()">Increment</button>
<script type="module" src="./scripts/counter.js"></script>
```

`src` and `href` are relative to the component HTML. Imports in an external
module resolve relative to the JavaScript file. A script containing static
`import` or `export` statements needs `type="module"`, whether inline or
external; a component script without imports can use `<script src="...">`.
The framework fetches and processes component scripts without the `external`
attribute, so their declarations can participate in component reactivity.

Do not confuse an external file with the `external` attribute: use that
attribute for third-party scripts loaded as-is, not code that needs component
state, `$refs`, or event-bus helpers. For precompiled CSP builds, follow the
Vite plugin's trusted script-directory restrictions and configure
`componentScriptRoots` for trusted shared directories when necessary. See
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

When the installed version supports WebMCP, opt in individual component
functions with a JSDoc description, `@webmcp`, and an `@param` tag for each
parameter. LadrillosJS registers the tools automatically; do not generate a
manual registration bridge. Use top-level `function` or `async function`
declarations with simple positional parameters, not arrow functions. For example:

```js
/**
 * Adds a todo.
 * @webmcp add_todo
 * @param {string} text - The task to add.
 */
function addTodo(text) {
  if (!text.trim()) throw new Error("Todo text is required.");
  todos = [...todos, text];
  return { text };
}
```

The JSDoc can also live in a component script loaded with `src`, without the
`external` attribute. Preserve the comments until LadrillosJS reads the
script; use `type="module"` when that file contains imports or exports.

The browser API is experimental and may be unavailable; ordinary component
behavior must still work. Tool names receive per-instance suffixes, so do not
hard-code them. Validate business rules, expose only intended actions, and
require appropriate authorization and confirmation for sensitive operations.
Consult [WebMCP tools](references/23-webmcp.md) for supported types, lifecycle,
scanner limitations, security, and testing.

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
[CSP guide](references/22-csp-and-security.md):
use the Vite plugin and `ladrillosjs/csp` as described there, preserving the
project's existing setup.
