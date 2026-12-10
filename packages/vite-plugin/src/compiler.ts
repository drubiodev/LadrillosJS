/**
 * The compiler reuses the runtime's own parser, so it needs a DOM. In a browser
 * that is free; in Node — where Vite runs — one has to be installed first.
 *
 * `ladrillosjs/compiler` is imported only after the globals are in place, and
 * only once, because a second Window would hand back Nodes from a different
 * realm than the ones already-loaded modules close over.
 */
import type { emitComponent, parseComponent } from "ladrillosjs/compiler";

export interface Compiler
{
    parseComponent: typeof parseComponent;
    emitComponent: typeof emitComponent;
}

/** Globals the parse path reaches for. Kept explicit so a miss fails loudly. */
const NEEDED = [
    "DOMParser",
    "document",
    "Node",
    "Element",
    "HTMLElement",
    "HTMLTemplateElement",
    "DocumentFragment",
    "ShadowRoot",
] as const;

let loading: Promise<Compiler> | undefined;

async function installDOM(): Promise<void>
{
    if (typeof (globalThis as Record<string, unknown>)["DOMParser"] !== "undefined") return;

    let happyDom: typeof import("happy-dom");
    try
    {
        happyDom = await import("happy-dom");
    }
    catch
    {
        throw new Error(
            "@ladrillosjs/vite-plugin needs a DOM to parse components. " +
            "Install happy-dom, or run Vite in an environment that already provides DOMParser."
        );
    }

    const window = new happyDom.Window({
        url: "http://localhost/",
        settings: {
            disableJavaScriptFileLoading: true,
            disableCSSFileLoading: true,
            handleDisabledFileLoadingAsSuccess: true,
            enableJavaScriptEvaluation: false,
            // Iframe loading is patched to be disabled by default in Happy DOM,
            // but enabling it behind a deny-all fetch interceptor keeps inert
            // about:blank/srcdoc behavior working without allowing SSRF.
            enableIframePageLoading: true,
            fetch: {
                interceptor: {
                    beforeAsyncRequest: async () =>
                        new happyDom.Response(null, {
                            status: 403,
                            statusText: "Component resource loading disabled",
                        }),
                    beforeSyncRequest: ({ request }) => ({
                        status: 403,
                        statusText: "Component resource loading disabled",
                        ok: false,
                        url: request.url,
                        redirected: false,
                        headers: new happyDom.Headers(),
                        body: null,
                    }),
                },
            },
            navigation: {
                disableMainFrameNavigation: true,
                disableChildPageNavigation: true,
            },
        },
    });
    const target = globalThis as Record<string, unknown>;
    const source = window as unknown as Record<string, unknown>;

    for (const name of NEEDED)
    {
        if (source[name] === undefined)
        {
            throw new Error(`happy-dom did not provide "${name}", which the parser needs.`);
        }
        target[name] ??= source[name];
    }
}

export function loadCompiler(): Promise<Compiler>
{
    loading ??= (async () =>
    {
        await installDOM();
        const mod = await import("ladrillosjs/compiler");
        return { parseComponent: mod.parseComponent, emitComponent: mod.emitComponent };
    })();

    return loading;
}
