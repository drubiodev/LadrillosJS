# LadrillosJS Vite starter

This app precompiles components with `@ladrillosjs/vite-plugin` and uses
`ladrillosjs/csp` in development and production. The production HTML includes
a Content Security Policy (CSP) that requires Trusted Types in supporting
browsers and leaves runtime code generation disabled.

## Run it

Use Node.js 22.12 or later. Run these commands from the starter directory.

```bash
npm ci
npm run dev
```

To check the production policy, stop the development server and run

```bash
npm run build
npm run preview
```

Open the preview URL. Change the name, click the counter and check the browser
console for CSP errors. The development server uses hot reloading, so only
the production build includes the CSP meta tag.

## Add a component

1. Create `components/my-thing.html` alongside `app-header.html` and
   `hello-card.html`. Keep component source under version control and
   outside `public/`, which Vite copies verbatim.
2. Add `"my-thing": "/components/my-thing.html"` to the registration map in
   `src/main.js`.
3. Use `<my-thing></my-thing>` in `index.html`.

Use literal names and paths. The plugin's `strict: true` option makes a
reported registration error fail the build. Dynamic paths, spreads and
`lazy: true` registrations cannot be precompiled. Keep all framework imports
on the CSP entry to avoid bundling the runtime compiler.

Treat component files as application code. Pass user input into authored
bindings as data. The built-in Trusted Types policy passes component HTML
through unchanged.

## Deploy

Deploy the contents of `dist/`. If your app lives under a subpath, set
[`base`](https://vite.dev/config/shared-options#base) in `vite.config.js`
and adjust navigation links in the header component.

When you control the server, prefer sending the policy from `vite.config.js`
as an HTTP response header. Remove the `production-csp` plugin once the
server supplies the same policy. Keep the LadrillosJS plugin enabled.
Import page CSS through `src/main.js`. Avoid CSS `@import` in components
because it requires an inline style element that this policy blocks.

See the [CSP guide](../../docs/22-csp-and-security.md) and the
[plugin options](../../packages/vite-plugin/README.md).
