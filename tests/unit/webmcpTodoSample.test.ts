import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emitComponent } from "../../src/compiler/emit";
import { parseComponent } from "../../src/core/component/extract";
import { createWebComponentClass } from "../../src/core/component/webcomponent";
import { extractWebMCPTools, registerWebMCPTools } from "../../src/core/component/webmcp";
import { setCodegenBackend } from "../../src/core/js/compiler";
import { runtimeBackend } from "../../src/core/js/runtimeBackend";
import { clearArtifacts, precompiledBackend, registerArtifacts, type ArtifactTable } from "../../src/core/js/precompiled";
import type { LadrillosComponent } from "../../src/types";
import { setErrorHandler } from "../../src/utils/devWarnings";

type Tool = {
  name: string;
  description: string;
  inputSchema: { properties: Record<string, unknown>; required: string[] };
  annotations?: { readOnlyHint: boolean };
  execute: (input: unknown) => Promise<unknown>;
};

let nextTag = 0;
const mounted: HTMLElement[] = [];

function installModelContext()
{
  const tools = new Map<string, Tool>();
  const context = {
    registerTool: vi.fn(async (tool: Tool, { signal }: { signal: AbortSignal }) =>
    {
      if (tools.has(tool.name)) throw new Error("Duplicate tool");
      tools.set(tool.name, tool);
      signal.addEventListener("abort", () => tools.delete(tool.name), { once: true });
    }),
    waitForToolsUntil: vi.fn(),
  };
  Object.defineProperty(document, "modelContext", { value: context, configurable: true });
  return { tools, context };
}

async function mount(component: LadrillosComponent): Promise<HTMLElement>
{
  customElements.define(component.tagName, createWebComponentClass(component, true));
  const element = document.createElement(component.tagName);
  const ready = new Promise<void>((resolve) =>
    element.addEventListener("ladrillos:ready", () => resolve(), { once: true }));
  document.body.appendChild(element);
  mounted.push(element);
  await ready;
  return element;
}

function toolNamed(tools: Map<string, Tool>, name: string): Tool
{
  const tool = [...tools.values()].find((item) => item.name.startsWith(`${name}__`));
  if (!tool) throw new Error(`Missing tool: ${name}`);
  return tool;
}

afterEach(() =>
{
  for (const element of mounted.splice(0)) element.remove();
  Reflect.deleteProperty(document, "modelContext");
  setCodegenBackend(runtimeBackend);
  clearArtifacts();
  setErrorHandler(null);
  vi.restoreAllMocks();
});

describe("WebMCP todo sample", () =>
{
  it.each(["runtime", "compiled"])("registers annotated functions and updates the UI with the %s backend", async (backend) =>
  {
    const { tools, context } = installModelContext();
    const source = readFileSync("samples/webmcp-todo/todo-app.html", "utf8");
    const component = await parseComponent(source, `webmcp-todo-${++nextTag}`, "http://localhost/todo.html");
    if (backend === "compiled")
    {
      const emitted = emitComponent(component, { format: "table" });
      const load = new Function(emitted.code.replace("export default", "return")) as () => ArtifactTable;
      registerArtifacts(load());
      setCodegenBackend(precompiledBackend);
      Object.assign(component, JSON.parse(emitComponent(component).descriptor));
    }

    const element = await mount(component);
    await vi.waitFor(() => expect(tools.size).toBe(4));
    expect(context.waitForToolsUntil).toHaveBeenCalledOnce();
    const add = toolNamed(tools, "add_todo");
    const list = toolNamed(tools, "list_todos");
    const complete = toolNamed(tools, "complete_todo");

    expect(add.inputSchema.required).toEqual(["text"]);
    expect(add.inputSchema.properties.text).toEqual({ type: "string", description: "The task to add." });
    expect(list.annotations).toEqual({ readOnlyHint: true });
    expect(add.annotations).toEqual({ readOnlyHint: false });
    expect(complete.annotations).toEqual({ readOnlyHint: false });
    expect(toolNamed(tools, "say_hi").annotations).toEqual({ readOnlyHint: false });
    expect(await add.execute({ text: "Buy milk" })).toEqual({ id: 1, text: "Buy milk", completed: false });
    expect(await list.execute({})).toEqual([{ id: 1, text: "Buy milk", completed: false }]);
    await vi.waitFor(() => expect(element.shadowRoot?.textContent).toContain("Open: Buy milk"));
    expect(await complete.execute({ id: 1 })).toEqual({ id: 1, text: "Buy milk", completed: true });
    await vi.waitFor(() => expect(element.shadowRoot?.textContent).toContain("Done: Buy milk"));
    await expect(add.execute({ text: "  " })).rejects.toThrow("non-empty string");
    await expect(add.execute({ text: 42 })).rejects.toThrow("Invalid or missing parameter");
    await expect(add.execute({ text: "x", unexpected: true })).rejects.toThrow("Unexpected parameter");
    await expect(complete.execute({ id: 99 })).rejects.toThrow("not found");
  });

  it("uses distinct stable names and cleans up on disconnect and reconnect", async () =>
  {
    const { tools } = installModelContext();
    const source = readFileSync("samples/webmcp-todo/todo-app.html", "utf8");
    const component = await parseComponent(source, `webmcp-instances-${++nextTag}`);
    const first = await mount(component);
    const second = document.createElement(component.tagName);
    document.body.appendChild(second);
    mounted.push(second);
    await vi.waitFor(() => expect(tools.size).toBe(8));
    const addTools = [...tools.values()].filter((tool) => tool.name.startsWith("add_todo__"));
    expect(new Set(addTools.map((tool) => tool.name)).size).toBe(2);
    await addTools[0].execute({ text: "First" });
    expect(first.shadowRoot?.textContent).toContain("First");
    expect(second.shadowRoot?.textContent).not.toContain("First");
    const firstName = addTools[0].name;
    first.remove();
    expect(tools.size).toBe(4);
    await expect(addTools[0].execute({ text: "Stale" })).rejects.toThrow("no longer available");
    document.body.appendChild(first);
    await vi.waitFor(() => expect(tools.size).toBe(8));
    expect(tools.has(firstName)).toBe(true);
  });

  it("leaves the app usable without WebMCP", async () =>
  {
    const source = readFileSync("samples/webmcp-todo/todo-app.html", "utf8");
    const component = await parseComponent(source, `webmcp-unavailable-${++nextTag}`);
    const element = await mount(component);
    expect(element.shadowRoot?.textContent).toContain("My todos");
  });

  it("supports annotated module-script functions", async () =>
  {
    const { tools } = installModelContext();
    const source = `<p>{count}</p><script type="module">
      let count = 0;
      /**
       * Increases the counter.
       * @webmcp increment
       * @param {number} amount - Amount to add.
       */
      export function increment(amount) { count += amount; return count; }
    </script>`;
    const component = await parseComponent(source, `webmcp-module-${++nextTag}`, "http://localhost/module.html");
    const element = await mount(component);
    await vi.waitFor(() => expect(tools.size).toBe(1));
    expect(await toolNamed(tools, "increment").execute({ amount: 2 })).toBe(2);
    await vi.waitFor(() => expect(element.shadowRoot?.textContent).toContain("2"));
  });

  it("does not register remaining tools after disconnect during asynchronous registration", async () =>
  {
    let finish!: () => void;
    const context = {
      registerTool: vi.fn(() => new Promise<void>((resolve) => { finish = resolve; })),
    };
    Object.defineProperty(document, "modelContext", { value: context, configurable: true });
    const source = readFileSync("samples/webmcp-todo/todo-app.html", "utf8");
    const component = await parseComponent(source, `webmcp-pending-${++nextTag}`);
    const element = await mount(component);
    await vi.waitFor(() => expect(context.registerTool).toHaveBeenCalledOnce());
    element.remove();
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(context.registerTool).toHaveBeenCalledOnce();
  });

  it("reports registration failures and removes tools already registered", async () =>
  {
    const model = installModelContext();
    const register = model.context.registerTool.getMockImplementation()!;
    model.context.registerTool.mockImplementationOnce(register).mockRejectedValueOnce(new Error("Registration denied"));
    const onError = vi.fn();
    setErrorHandler(onError);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const source = readFileSync("samples/webmcp-todo/todo-app.html", "utf8");
    const component = await parseComponent(source, `webmcp-error-${++nextTag}`);
    const element = await mount(component);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
    expect(model.tools.size).toBe(0);
    expect(element.shadowRoot?.textContent).toContain("My todos");
  });
});

describe("WebMCP JSDoc extraction", () =>
{
  it("reports conflicting, repeated, or malformed access tags", () =>
  {
    for (const tags of [
      "@webmcpReadOnly\n * @webmcpWrite",
      "@webmcpWrite\n * @webmcpWrite",
      "@webmcpReadOnly false",
      "@webmcpWrite true",
    ])
    {
      const source = `/**\n * Test.\n * @webmcp test\n * ${tags}\n */\nfunction test() {}`;
      const report = vi.fn();
      expect(extractWebMCPTools([{ content: source, type: null }], report)).toEqual([]);
      expect(report).toHaveBeenCalledOnce();
    }
  });

  it("ignores examples in strings, templates, regexes, and nested functions", () =>
  {
    const source = [
      'const example = "/** @webmcp fake */ function fake() {}";',
      'const template = `example ${`/** @webmcp fake */ function fake() {}`} end`;',
      "const pattern = /a{2}/;",
      "let count = 2; count++ / 2;",
      "function outer() { /** @webmcp nested */ function nested() {} }",
      "/**",
      " * Finds an item.",
      " * @webmcp find_item",
      " * @param {string} query - Search text.",
      " * @param {number} [limit] - Maximum results.",
      " */",
      "async function find(query, limit) {}",
    ].join("\n");
    const report = vi.fn();
    const tools = extractWebMCPTools([{ content: source, type: null }], report);
    expect(report).not.toHaveBeenCalled();
    expect(tools).toMatchObject([{
      name: "find_item",
      functionName: "find",
      parameters: [
        { name: "query", type: "string", optional: false },
        { name: "limit", type: "number", optional: true },
      ],
    }]);
  });

  it("reports unsupported or missing parameter metadata instead of exposing an incomplete tool", () =>
  {
    const source = "/**\n * Test.\n * @webmcp test\n * @param {Date} date - A date.\n */\nfunction test(date) {}";
    const report = vi.fn();
    expect(extractWebMCPTools([{ content: source, type: null }], report)).toEqual([]);
    expect(report).toHaveBeenCalledOnce();
    expect(report.mock.calls[0][0].message).toContain("Unsupported @param");
  });

  it("fails closed when ambiguous regex syntax could make a nested annotation look top-level", () =>
  {
    const source = `function removeAll() {}
      if (true) /}/.test("}");
      function outer() {
        /**
         * Nested only.
         * @webmcp remove_all
         */
        function removeAll() {}
      }`;
    const report = vi.fn();
    expect(extractWebMCPTools([{ content: source, type: null }], report)).toEqual([]);
    expect(report).toHaveBeenCalledOnce();
    expect(report.mock.calls[0][0].message).toContain("Cannot safely scan");
  });

  it("validates arrays and optional arguments and calls parameters in function order", async () =>
  {
    const source = `/**
      * Combines values.
      * @webmcp combine
      * @param {number} [count] - Optional count.
      * @param {string[]} values - Values to combine.
      */
      function combine(values, count) {}`;
    const report = vi.fn();
    const tools = extractWebMCPTools([{ content: source, type: null }], report);
    const model = installModelContext();
    const combine = vi.fn((values: string[], count?: number) => ({ values, count }));
    await registerWebMCPTools(model.context, tools, { combine }, 123, new AbortController().signal);
    const tool = toolNamed(model.tools, "combine");
    expect(tool.annotations).toBeUndefined();
    expect(tool.inputSchema.required).toEqual(["values"]);
    expect(tool.inputSchema.properties.values).toEqual({
      type: "array", items: { type: "string" }, description: "Values to combine.",
    });
    expect(await tool.execute({ values: ["a"] })).toEqual({ values: ["a"], count: undefined });
    expect(combine).toHaveBeenCalledWith(["a"], undefined);
    await expect(tool.execute({ values: ["a", 3] })).rejects.toThrow("Invalid or missing parameter");
    await expect(tool.execute({ values: Array(1) })).rejects.toThrow("Invalid or missing parameter");
    await expect(tool.execute({ values: ["a"], count: Number.NaN })).rejects.toThrow("Invalid or missing parameter");
    await expect(tool.execute(Object.create({ values: ["inherited"] }))).rejects.toThrow("Invalid or missing parameter");
    expect(report).not.toHaveBeenCalled();
  });
});
