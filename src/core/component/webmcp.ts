import type { ScriptElement } from "../../types";

type JsonType = "string" | "number" | "integer" | "boolean" | "object";

interface ToolParameter
{
  name: string;
  type: JsonType;
  array: boolean;
  optional: boolean;
  description: string;
}

export interface WebMCPTool
{
  name: string;
  functionName: string;
  description: string;
  parameters: ToolParameter[];
  inputSchema: ReturnType<typeof createInputSchema>;
  annotations?: ToolMetadata["annotations"];
}

interface ToolMetadata
{
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean; untrustedContentHint?: boolean };
}

export interface ToolRegistry
{
  registerTool(
    tool: {
      name: string;
      execute: (input: unknown, options?: { signal?: AbortSignal }) => Promise<unknown>;
    } & (ToolMetadata | { naturalLanguageProperties: ToolMetadata & { outputSchema: object } }),
    options: { signal: AbortSignal },
  ): void | Promise<void>;
  waitForToolsUntil?(promise: Promise<void>): void;
}

let nextInstanceId = 0;

export function newWebMCPInstanceId(): number
{
  return ++nextInstanceId;
}

// Skip strings and templates, including nested template expressions, so text
// containing an example JSDoc comment cannot accidentally expose a tool.
function skipQuoted(code: string, start: number): number
{
  const quote = code[start];
  let i = start + 1;
  while (i < code.length)
  {
    if (code[i] === "\\") { i += 2; continue; }
    if (code[i] === quote) return i + 1;
    if (quote === "`" && code[i] === "$" && code[i + 1] === "{")
    {
      i = scanScript(code, i + 2);
      continue;
    }
    i++;
  }
  return i;
}

function skipRegex(code: string, start: number): number
{
  let i = start + 1;
  let inClass = false;
  while (i < code.length)
  {
    if (code[i] === "\\") { i += 2; continue; }
    if (code[i] === "[") inClass = true;
    else if (code[i] === "]") inClass = false;
    else if (code[i] === "/" && !inClass)
    {
      i++;
      while (/[a-z]/i.test(code[i] ?? "")) i++;
      return i;
    }
    if (code[i] === "\n") return i;
    i++;
  }
  return i;
}

function regexAllowed(previous: string): boolean
{
  return previous === "" || /[({[=,:;!?&|+\-*%^~<>]/.test(previous) ||
    /^(return|throw|case|delete|void|typeof|instanceof|in|of|yield|await|else|do|break|continue|debugger)$/.test(previous);
}

function ambiguousSlash(previous: string): boolean
{
  return previous === ")" || previous === "]" || previous === "}";
}

function ambiguousSyntax(): Error
{
  return new Error("Cannot safely scan @webmcp after an ambiguous / expression. Place annotated functions before it or move it to another script.");
}

function canStartDeclaration(previous: string): boolean
{
  if (!previous || previous === ";" || previous === "}") return true;
  // Allow a preceding value in semicolon-free scripts. Exclude operators
  // and keywords that would turn a named function into an expression.
  return /^[\w$)\]]/.test(previous) && !regexAllowed(previous) && !/^(new|default|extends)$/.test(previous);
}

// Share the same lexical rules inside template substitutions. Only the outer
// scan receives a visitor, so interpolated examples can never register tools.
function scanScript(code: string, start: number, visit?: (comment: string, next: number) => void): number
{
  let depth = 0;
  let previous = "";
  let i = start;
  while (i < code.length)
  {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === "`")
    {
      i = skipQuoted(code, i);
      previous = "value";
    }
    else if (ch === "/" && code[i + 1] === "/")
    {
      const end = code.indexOf("\n", i + 2);
      i = end < 0 ? code.length : end;
    }
    else if (ch === "/" && code[i + 1] === "*")
    {
      const end = code.indexOf("*/", i + 2);
      if (end < 0) return code.length;
      const next = end + 2;
      if (visit && depth === 0 && code[i + 2] === "*" &&
          canStartDeclaration(previous))
      {
        const comment = code.slice(i, next);
        if (/@webmcp(?:\s|\*\/|$)/.test(comment)) visit(comment, next);
      }
      i = next;
    }
    else if (ch === "/" && regexAllowed(previous))
    {
      i = skipRegex(code, i);
      previous = "value";
    }
    else if (ch === "/" && ambiguousSlash(previous))
    {
      if (visit && !code.includes("@webmcp", i)) return code.length;
      throw ambiguousSyntax();
    }
    else if ((ch === "+" || ch === "-") && code[i + 1] === ch)
    {
      i += 2;
      previous = "value";
    }
    else if (/[A-Za-z_$]/.test(ch))
    {
      const start = i++;
      while (i < code.length && /[\w$]/.test(code[i])) i++;
      previous = code.slice(start, i);
    }
    else
    {
      if (ch === "{" || ch === "(" || ch === "[") depth++;
      else if (ch === "}" || ch === ")" || ch === "]")
      {
        if (!visit && depth === 0 && ch === "}") return i + 1;
        if (--depth < 0) throw new Error("Cannot safely determine the scope of @webmcp annotations.");
      }
      if (!/\s/.test(ch)) previous = ch;
      i++;
    }
  }
  return i;
}

// The schema is identical across instances. Freeze it before sharing it with
// the browser so a shim cannot change another instance's validation rules.
function createInputSchema(parameters: ToolParameter[])
{
  const properties = Object.fromEntries(parameters.map(({ name, type, array, description }) =>
    [name, Object.freeze(array
      ? { type: "array", items: Object.freeze({ type }), description }
      : { type, description })],
  ));
  const required = parameters.filter((p) => !p.optional).map((p) => p.name);
  return Object.freeze({
    type: "object",
    properties: Object.freeze(properties),
    required: Object.freeze(required),
    additionalProperties: false,
  });
}

function parseTool(comment: string, declaration: string): WebMCPTool
{
  const lines = comment.slice(3, -2).split(/\r?\n/)
    .map((line) => line.replace(/^\s*\*?\s?/, "").trim());
  const markers = lines.filter((line) => /^@webmcp(?:\s|$)/.test(line));
  if (markers.length !== 1)
  {
    throw new Error("A tool must have exactly one @webmcp tag.");
  }

  const fn = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/.exec(declaration);
  if (!fn)
  {
    throw new Error("@webmcp must precede a top-level function declaration with simple parameters.");
  }

  const marker = /^@webmcp(?:\s+([A-Za-z0-9_.-]+))?$/.exec(markers[0]);
  if (!marker) throw new Error(`Invalid @webmcp tag: ${markers[0]}`);
  const name = marker[1] ?? fn[1];
  if (!/^[A-Za-z0-9_.-]+$/.test(name) || name.length > 100)
  {
    throw new Error(`WebMCP tool name "${name}" must use letters, digits, _, - or . and be at most 100 characters.`);
  }

  const descriptionLines: string[] = [];
  for (const line of lines)
  {
    if (line.startsWith("@")) break;
    if (line) descriptionLines.push(line);
  }
  const description = descriptionLines.join(" ");
  if (!description) throw new Error(`WebMCP tool "${name}" needs a description.`);

  const hints: NonNullable<ToolMetadata["annotations"]> = {};
  for (const tag of lines)
  {
    if (tag === markers[0] || !/^@webmcp/i.test(tag)) continue;
    if ((tag === "@webmcpReadOnly" || tag === "@webmcpWrite") && hints.readOnlyHint === undefined)
    {
      hints.readOnlyHint = tag === "@webmcpReadOnly";
    }
    else if (tag === "@webmcpUntrustedContent" && !hints.untrustedContentHint)
    {
      hints.untrustedContentHint = true;
    }
    else
    {
      throw new Error(`Invalid, repeated or conflicting WebMCP tag on "${name}": ${tag}`);
    }
  }

  const signature = fn[2].trim()
    ? fn[2].split(",").map((parameter) => parameter.trim())
    : [];
  if (signature.some((parameter) => !/^[A-Za-z_$][\w$]*$/.test(parameter)) ||
      new Set(signature).size !== signature.length)
  {
    throw new Error(`WebMCP tool "${name}" only supports simple positional parameters.`);
  }

  const parameters = new Map<string, ToolParameter>();
  for (const line of lines.filter((value) => /^@param(?:\s|$)/.test(value)))
  {
    const param = /^@param\s+\{(string|number|integer|boolean|object)(\[\])?\}\s+(?:\[([A-Za-z_$][\w$]*)\]|([A-Za-z_$][\w$]*))(?:\s+-?\s*(.*))?$/.exec(line);
    if (!param)
    {
      throw new Error(`Unsupported @param on WebMCP tool "${name}": ${line}`);
    }
    const optional = param[3] !== undefined;
    const paramName = param[3] ?? param[4];
    if (parameters.has(paramName))
    {
      throw new Error(`Duplicate @param "${paramName}" on WebMCP tool "${name}".`);
    }
    parameters.set(paramName, {
      name: paramName,
      type: param[1] as JsonType,
      array: Boolean(param[2]),
      optional,
      description: param[5] ?? "",
    });
  }
  if (signature.length !== parameters.size || signature.some((param) => !parameters.has(param)))
  {
    throw new Error(`Every parameter of WebMCP tool "${name}" must have a matching @param.`);
  }
  const ordered = signature.map((param) => parameters.get(param)!);
  return {
    name,
    functionName: fn[1],
    description,
    parameters: ordered,
    inputSchema: createInputSchema(ordered),
    annotations: Object.keys(hints).length ? Object.freeze(hints) : undefined,
  };
}

/**
 * Extract only opted-in top-level function declarations, without executing code
 * or interpreting documentation-like text inside strings and template literals.
 */
export function extractWebMCPTools(
  scripts: ScriptElement[],
  reportError: (error: Error) => void,
): WebMCPTool[]
{
  const tools: WebMCPTool[] = [];
  const names = new Set<string>();
  for (const script of scripts)
  {
    const code = script.content;
    if (!code.includes("@webmcp")) continue;
    try
    {
      scanScript(code, 0, (comment, next) =>
      {
        try
        {
          const tool = parseTool(comment, code.slice(next).trimStart());
          if (names.has(tool.name))
          {
            throw new Error(`Duplicate WebMCP tool name "${tool.name}" in one component.`);
          }
          names.add(tool.name);
          tools.push(tool);
        }
        catch (cause)
        {
          reportError(cause instanceof Error ? cause : new Error(String(cause)));
        }
      });
    }
    catch (cause)
    {
      reportError(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }
  return tools;
}

function matchesType(value: unknown, type: JsonType): boolean
{
  if (type === "integer") return typeof value === "number" && Number.isInteger(value);
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  if (type === "object") return value !== null && typeof value === "object" && !Array.isArray(value);
  return typeof value === type;
}

function matchesParameter(value: unknown, parameter: ToolParameter): boolean
{
  if (!parameter.array) return matchesType(value, parameter.type);
  if (!Array.isArray(value)) return false;
  for (const item of value)
  {
    if (!matchesType(item, parameter.type)) return false;
  }
  return true;
}

export async function registerWebMCPTools(
  registry: ToolRegistry,
  tools: WebMCPTool[],
  state: Record<string, unknown>,
  instanceId: number,
  signal: AbortSignal,
  useToolManager = false,
): Promise<void>
{
  for (const tool of tools)
  {
    if (signal.aborted) return;
    const fn = state[tool.functionName];
    if (!Object.prototype.hasOwnProperty.call(state, tool.functionName) || typeof fn !== "function")
    {
      throw new Error(`WebMCP function "${tool.functionName}" is not available in component state.`);
    }
    const metadata = {
      description: `${tool.description} (Component instance ${instanceId}.)`,
      inputSchema: tool.inputSchema,
      ...(tool.annotations && { annotations: tool.annotations }),
    };
    await registry.registerTool({
      name: `${tool.name}__${instanceId}`,
      // The draft requires an output schema. {} accepts any JSON result.
      ...(useToolManager ? { naturalLanguageProperties: { ...metadata, outputSchema: {} } } : metadata),
      execute: async (input, options) =>
      {
        if (signal.aborted) throw new Error(`WebMCP tool "${tool.name}" is no longer available.`);
        options?.signal?.throwIfAborted();
        if (input === null || typeof input !== "object" || Array.isArray(input))
        {
          throw new Error(`WebMCP tool "${tool.name}" expects an object.`);
        }
        const values = input as Record<string, unknown>;
        for (const key of Object.keys(values))
        {
          if (!Object.prototype.hasOwnProperty.call(tool.inputSchema.properties, key))
          {
            throw new Error(`Unexpected parameter "${key}" for WebMCP tool "${tool.name}".`);
          }
        }
        const args = tool.parameters.map((parameter) =>
        {
          const value = Object.prototype.hasOwnProperty.call(values, parameter.name)
            ? values[parameter.name]
            : undefined;
          if (value === undefined && parameter.optional) return undefined;
          if (!matchesParameter(value, parameter))
          {
            throw new Error(`Invalid or missing parameter "${parameter.name}" for WebMCP tool "${tool.name}".`);
          }
          return value;
        });
        return fn(...args);
      },
    }, { signal });
  }
}
