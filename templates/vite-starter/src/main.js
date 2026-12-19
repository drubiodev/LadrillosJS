import { configure, registerComponents } from "ladrillosjs/csp";

import "./app.css";

configure({
    onError: (error) =>
    {
        // Replace with your telemetry sink. Framework errors are logged either way.
        console.error("[app]", error.message, error.cause ?? "");
    },
});

// Literal paths let the Vite plugin precompile each trusted component.
await registerComponents({
    "app-header": "/components/app-header.html",
    "hello-card": "/components/hello-card.html",
});
