import { defineConfig } from "vite";
import ladrillos from "@ladrillosjs/vite-plugin";

// Static hosts can use the meta policy. Prefer an HTTP header when available.
const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "require-trusted-types-for 'script'",
    "trusted-types ladrillosjs",
].join("; ");

export default defineConfig({
    plugins: [
        ladrillos({ strict: true, dev: true }),
        {
            name: "production-csp",
            apply: "build",
            transformIndexHtml() {
                return [{
                    tag: "meta",
                    attrs: { "http-equiv": "Content-Security-Policy", content: policy },
                    injectTo: "head-prepend",
                }];
            },
        },
    ],
    build: {
        // Surfaces oversized bundles early rather than at deploy time.
        chunkSizeWarningLimit: 300,
    },
});
