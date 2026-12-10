import { EVENTS } from "../../common/events.js";

// The same dev IIFE build the shell loads; the sandboxed iframe fetches its
// own copy so the user's components run in a fully isolated document.
// Resolved against the page URL so it works on whatever port serves the repo.
const LADRILLOS_SRC = new URL(
  "../../dist-cdn/ladrillos.dev.iife.js",
  location.href
).href;

let errorMsg = "";

const inlineScriptJson = (value) =>
  JSON.stringify(value).replace(/</g, "\\u003c");

// Build & mount the preview: register every file as a component, then
// instantiate the first one (the "root") inside the sandboxed iframe.
function build(files)
{
  if (!files || files.length === 0) return;
  errorMsg = "";

  const registrations = files.map((file) =>
  {
    return { tag: file.tag, code: file.code };
  });
  const rootTag = registrations[0].tag;

  const doc = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; }
      body { padding: 8px; font-family: system-ui, sans-serif; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script src="${LADRILLOS_SRC}"><\/script>
    <script type="module">
      const post = (message) =>
        parent.postMessage({ __repl: "error", message }, "*");

      ladrillosjs.configure({ onError: (err) => post(err?.message || String(err)) });
      window.addEventListener("error", (e) => post(e.message));
      window.addEventListener("unhandledrejection", (e) =>
        post(e.reason?.message || String(e.reason))
      );

      const files = ${inlineScriptJson(registrations)};
      try {
        // The sandbox creates its own Blob URLs, keeping them in the opaque
        // origin instead of requiring access to parent-created resources.
        for (const f of files) {
          const url = URL.createObjectURL(
            new Blob([f.code], { type: "text/html" })
          );
          try {
            await ladrillosjs.registerComponent(f.tag, url + "#.html", true);
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        document
          .getElementById("mount")
          .appendChild(document.createElement(${inlineScriptJson(rootTag)}));
      } catch (e) {
        post(e?.message || String(e));
      }
    <\/script>
  </body>
</html>`;

  $refs.frame.srcdoc = doc;
}

// Rebuild when the editor sends fresh sources.
$listen(EVENTS.PREVIEW_BUILD, (data) => build(data.files));

// Show editor-side messages (e.g. rename validation) in the error strip.
$listen(EVENTS.PREVIEW_ERROR, (msg) =>
{
  errorMsg = msg;
});

// Surface framework/runtime errors reported from inside the sandbox.
window.addEventListener("message", (e) =>
{
  if (e.source !== $refs.frame.contentWindow) return;
  if (
    e.data &&
    e.data.__repl === "error" &&
    typeof e.data.message === "string"
  )
  {
    errorMsg = e.data.message;
  }
});
