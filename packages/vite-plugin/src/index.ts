import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import MagicString from "magic-string";
import { parseAst, type Plugin } from "vite";
import { loadCompiler } from "./compiler";
import { scanRegistrations, type ComponentRef } from "./scan";

export interface LadrillosOptions
{
    /**
     * Package specifier the emitted artifacts import from. `ladrillosjs/csp` is
     * the entry with no `Function` in it, which is the whole point.
     */
    runtimeImport?: string;
    /**
     * Precompile during `vite serve` as well. Off by default so editing a
     * component stays a plain file reload; turn it on to develop against the
     * same CSP the production page will run under.
     */
    dev?: boolean;
    /** Turn "could not precompile this registration" from a warning into an error. */
    strict?: boolean;
    /**
     * Extra directories local component scripts may be read from. Scripts are
     * always limited to their component directory by default.
     */
    componentScriptRoots?: string[];
}

const VIRTUAL_PREFIX = "\0ladrillos-artifact:";
const SCANNABLE = /\.[cm]?[jt]sx?(?:$|\?)/;
const SCRIPT_EXTENSIONS = new Set([
    ".cjs",
    ".js",
    ".jsx",
    ".mjs",
    ".ts",
    ".tsx",
]);

interface Resolved extends ComponentRef
{
    file: string;
}

function isWithin(root: string, candidate: string): boolean
{
    const relative = path.relative(root, candidate);
    return relative === "" ||
        (relative !== ".." &&
            !relative.startsWith(`..${path.sep}`) &&
            !path.isAbsolute(relative));
}

function canonicalRoots(...roots: string[]): string[]
{
    return [...new Set(roots)]
        .map((root) =>
        {
            try
            {
                return realpathSync(root);
            }
            catch
            {
                return undefined;
            }
        })
        .filter((root): root is string => root !== undefined);
}

/**
 * Resolves a registration path to a file on disk.
 *
 * At runtime these paths resolve against the *page* URL, not the module doing
 * the registering, and the two only coincide when the entry module sits at the
 * web root. Rather than pick a winner, try both and require exactly one to
 * exist — an ambiguous path is reported instead of guessed at.
 */
function resolveComponent(
    ref: ComponentRef,
    importer: string,
    root: string,
    publicDir: string,
    allowedRoots: string[],
): Resolved | string
{
    if (!/^\.{0,2}\//.test(ref.path))
    {
        return `"${ref.path}" is not a relative or root-absolute path`;
    }

    const candidates = ref.path.startsWith("/")
        ? [path.join(root, ref.path), path.join(publicDir, ref.path)]
        : [
            path.resolve(path.dirname(importer), ref.path),
            path.resolve(root, ref.path),
            path.resolve(publicDir, ref.path),
        ];

    let escapedRoot = false;
    const found = [...new Set(candidates)]
        .flatMap((candidate) =>
        {
            try
            {
                const target = statSync(candidate).isFile()
                    ? candidate
                    : path.join(candidate, "index.html");
                if (!statSync(target).isFile()) return [];
                const real = realpathSync(target);
                if (!allowedRoots.some((allowed) => isWithin(allowed, real)))
                {
                    escapedRoot = true;
                    return [];
                }
                return [real];
            }
            catch
            {
                return [];
            }
        });

    const unique = [...new Set(found)];
    if (unique.length === 0)
    {
        if (escapedRoot)
        {
            return `"${ref.path}" resolves outside the Vite root and public directory`;
        }
        return `no file found for "${ref.path}"`;
    }
    if (unique.length > 1)
    {
        return (
            `"${ref.path}" is ambiguous — it exists both next to the importer and at the ` +
            `project root. Make it unambiguous so the build and the browser agree.`
        );
    }

    return { ...ref, file: unique[0] };
}

/** `defineCompiled` defaults to shadow DOM, so only pass the flag when it differs. */
function defineCall(local: string, ref: ComponentRef): string
{
    return ref.useShadowDOM === false ? `${local}({useShadowDOM:false})` : `${local}()`;
}

export default function ladrillos(options: LadrillosOptions = {}): Plugin
{
    const runtimeImport = options.runtimeImport ?? "ladrillosjs/csp";
    const strict = options.strict ?? false;

    let root = process.cwd();
    let publicDir = path.resolve(root, "public");
    let active = true;
    let allowedComponentRoots = canonicalRoots(root, publicDir);
    let componentScriptRoots: string[] = [];
    const artifacts = new Map<string, Resolved>();
    const artifactKeys = new Map<string, string>();

    function artifactId(ref: Resolved): string
    {
        const key = `${ref.file}\0${ref.name}`;
        const existing = artifactKeys.get(key);
        if (existing) return existing;

        const id = VIRTUAL_PREFIX +
            createHash("sha256").update(key).digest("hex");
        artifacts.set(id, ref);
        artifactKeys.set(key, id);
        return id;
    }

    async function assertArtifactFile(file: string): Promise<void>
    {
        const actual = await realpath(file);
        if (
            actual !== file ||
            !allowedComponentRoots.some((allowed) => isWithin(allowed, actual))
        )
        {
            throw new Error(
                `Refusing to load component artifact outside the Vite root or ` +
                `public directory: "${file}".`
            );
        }
    }

    async function loadComponentResource(
        resourceUrl: string,
        componentFile: string,
    ): Promise<string>
    {
        let url: URL;
        try
        {
            url = new URL(resourceUrl);
        }
        catch
        {
            throw new Error(
                `Component resource is not a valid URL: "${resourceUrl}".`
            );
        }

        if (url.protocol !== "file:")
        {
            throw new Error(
                `Blocked network resource "${resourceUrl}" while compiling ` +
                `"${path.relative(root, componentFile)}". Mark the script as ` +
                `"external" to load it in the browser instead.`
            );
        }

        const requested = fileURLToPath(url);
        const actual = await realpath(requested);
        const allowed = [
            path.dirname(componentFile),
            ...componentScriptRoots,
        ].some((allowedRoot) => isWithin(allowedRoot, actual));

        if (!allowed)
        {
            throw new Error(
                `Blocked component script outside its component directory: ` +
                `"${resourceUrl}". Configure componentScriptRoots only for a ` +
                `trusted shared directory.`
            );
        }

        if (!SCRIPT_EXTENSIONS.has(path.extname(actual).toLowerCase()))
        {
            throw new Error(
                `Blocked component script with unsupported extension: ` +
                `"${resourceUrl}".`
            );
        }

        const details = await stat(actual);
        if (!details.isFile())
        {
            throw new Error(`Component script is not a file: "${resourceUrl}".`);
        }

        return readFile(actual, "utf8");
    }

    return {
        name: "ladrillosjs",
        // Registrations are read as ESTree, which cannot represent TypeScript,
        // so this has to run after Vite's esbuild transform. `pre` demonstrably
        // breaks on a .ts entry.
        enforce: "post",

        configResolved(config)
        {
            root = config.root;
            publicDir = config.publicDir || path.resolve(root, "public");
            active = config.command === "build" || options.dev === true;
            allowedComponentRoots = canonicalRoots(root, publicDir);
            componentScriptRoots = [
                ...new Set((options.componentScriptRoots ?? []).map((scriptRoot) =>
                {
                    const configured = path.resolve(root, scriptRoot);
                    let canonical: string;
                    try
                    {
                        canonical = realpathSync(configured);
                    }
                    catch
                    {
                        throw new Error(
                            `componentScriptRoots entry does not exist: ` +
                            `"${scriptRoot}".`
                        );
                    }
                    if (!statSync(canonical).isDirectory())
                    {
                        throw new Error(
                            `componentScriptRoots entry is not a directory: ` +
                            `"${scriptRoot}".`
                        );
                    }
                    return canonical;
                })),
            ];
        },

        resolveId(id)
        {
            return active && artifacts.has(id) ? id : null;
        },

        async load(id)
        {
            if (!active) return null;
            const artifact = artifacts.get(id);
            if (!artifact) return null;
            const { file, name: tagName } = artifact;

            await assertArtifactFile(file);
            this.addWatchFile(file);

            const source = await readFile(file, "utf8");
            const { parseComponent, emitComponent } = await loadCompiler();

            const component = await parseComponent(
                source,
                tagName,
                pathToFileURL(file).href,
                {
                    resolveStyleHrefs: false,
                    loadResource: (url) => loadComponentResource(url, file),
                },
            );

            // Parsing needs a real file: URL to resolve external scripts against,
            // but sourcePath only ever surfaces in dev warnings — shipping it
            // would put the build machine's home directory in the bundle.
            component.sourcePath = path.relative(root, file);

            return emitComponent(component, { runtimeImport }).code;
        },

        async transform(code, id)
        {
            if (!active) return null;
            if (id.startsWith(VIRTUAL_PREFIX)) return null;
            if (!SCANNABLE.test(id) || id.includes("/node_modules/")) return null;
            // Cheap gate: parsing every module in the graph is not worth it.
            if (!code.includes("registerComponent")) return null;

            const { rewrites, skips } = scanRegistrations(parseAst(code, undefined, id));

            for (const skip of skips) report(this, id, skip.start, skip.reason);
            if (rewrites.length === 0) return null;

            const source = new MagicString(code);
            const imports: string[] = [];
            let next = 0;
            let changed = false;

            for (const rewrite of rewrites)
            {
                const resolved: Resolved[] = [];
                let failure: string | undefined;

                for (const ref of rewrite.components)
                {
                    const result = resolveComponent(
                        ref,
                        id,
                        root,
                        publicDir,
                        allowedComponentRoots,
                    );
                    if (typeof result === "string")
                    {
                        failure = result;
                        break;
                    }
                    resolved.push(result);
                }

                if (failure !== undefined)
                {
                    report(this, id, rewrite.start, failure);
                    continue;
                }

                const calls = resolved.map((ref) =>
                {
                    const local = `__ljs_define_${next++}`;
                    imports.push(
                        `import ${local} from ${JSON.stringify(artifactId(ref))};`
                    );
                    return defineCall(local, ref);
                });

                // registerComponents resolves to a result object callers may read,
                // so the batch form keeps that shape.
                const replacement =
                    rewrite.kind === "one"
                        ? calls[0] ?? "undefined"
                        : `(${[
                            ...calls,
                            JSON.stringify({
                                success: resolved.map((r) => r.name),
                                failed: [],
                                skipped: [],
                            }),
                        ].join(",")})`;

                source.overwrite(rewrite.start, rewrite.end, replacement);
                changed = true;
            }

            if (!changed) return null;

            source.prepend(`${imports.join("\n")}\n`);
            return { code: source.toString(), map: source.generateMap({ hires: true }) };
        },
    };

    function report(
        ctx: { warn: (message: string) => void; error: (message: string) => never; },
        id: string,
        position: number,
        reason: string
    ): void
    {
        const message =
            `Left a component registration for the runtime to handle: ${reason}. ` +
            `(${path.relative(root, id.split("?")[0])}, offset ${position}) ` +
            `The page will need script-src 'unsafe-eval' unless this is precompiled.`;

        if (strict) ctx.error(message);
        else ctx.warn(message);
    }
}

export { ladrillos };
