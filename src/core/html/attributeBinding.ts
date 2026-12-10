import type { BindingDescriptor } from "../../types";

const BOOLEAN_ATTRIBUTES = new Set([
  "disabled",
  "checked",
  "readonly",
  "required",
  "selected",
  "hidden",
  "multiple",
  "autofocus",
  "open",
  "novalidate",
  "formnovalidate",
  "inert",
  "reversed",
  "loop",
  "muted",
  "controls",
  "autoplay",
  "playsinline",
  "default",
  "ismap",
  "allowfullscreen",
]);

const URL_ATTRIBUTES = new Set([
  "action",
  "archive",
  "background",
  "cite",
  "classid",
  "codebase",
  "data",
  "formaction",
  "href",
  "longdesc",
  "manifest",
  "poster",
  "profile",
  "src",
  "usemap",
  "xlink:href",
]);

const URL_LIST_ATTRIBUTES = new Set(["imagesrcset", "ping", "srcset"]);
const NAVIGATION_SCHEMES = new Set(["mailto", "sms", "tel"]);
const IMAGE_DATA_ELEMENTS = new Set(["IMG", "INPUT", "SOURCE", "VIDEO"]);
const BLOB_MEDIA_ELEMENTS = new Set([
  "AUDIO",
  "IMG",
  "INPUT",
  "SOURCE",
  "TRACK",
  "VIDEO",
]);
const BLOCKED_CUSTOM_PROPERTY_NAMES = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);
const STYLE_BINDING_TOKEN = /\uE000(\d+)\uE001/g;
const warnedBindings = new WeakMap<Element, Set<string>>();

export interface BoundAttributeOptions
{
  pureBinding?: boolean;
  template?: string;
  values?: readonly unknown[];
}

function warnBlocked(
  element: Element,
  attributeName: string,
  reason: string,
): void
{
  const key = `${attributeName}:${reason}`;
  let messages = warnedBindings.get(element);
  if (!messages)
  {
    messages = new Set();
    warnedBindings.set(element, messages);
  }
  if (messages.has(key)) return;
  messages.add(key);

  console.warn(
    `[LadrillosJS] Blocked dynamic "${attributeName}" binding on ` +
    `<${element.localName}>: ${reason}.`,
  );
}

function blockAttribute(
  element: Element,
  attributeName: string,
  reason: string,
): void
{
  element.removeAttribute(attributeName);
  warnBlocked(element, attributeName, reason);
}

function replaceAttribute(
  element: Element,
  attributeName: string,
  replacement: string,
  reason: string,
): void
{
  element.setAttribute(attributeName, replacement);
  warnBlocked(element, attributeName, reason);
}

function normalizedScheme(value: string): string | null
{
  const compact = value.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  const match = compact.match(/^([a-z][a-z0-9+.-]*):/i);
  return match ? match[1].toLowerCase() : null;
}

function isSafeDataImage(element: Element, attributeName: string, value: string): boolean
{
  if (
    attributeName !== "poster" &&
    !(
      attributeName === "src" &&
      IMAGE_DATA_ELEMENTS.has(element.tagName)
    )
  )
  {
    return false;
  }

  return /^data:image\/(?:avif|bmp|gif|jpe?g|png|webp|x-icon)(?:;[a-z0-9=.+_-]+)*;base64,/i.test(
    value.replace(/[\u0000-\u0020\u007f-\u009f]/g, ""),
  );
}

function isSafeUrl(
  element: Element,
  attributeName: string,
  value: string,
): boolean
{
  const scheme = normalizedScheme(value);
  if (scheme === null) return true;
  if (scheme === "http" || scheme === "https") return true;

  if (
    NAVIGATION_SCHEMES.has(scheme) &&
    attributeName === "href" &&
    (element.tagName === "A" || element.tagName === "AREA")
  )
  {
    return true;
  }

  if (scheme === "data")
  {
    return isSafeDataImage(element, attributeName, value);
  }

  if (
    scheme === "blob" &&
    BLOB_MEDIA_ELEMENTS.has(element.tagName) &&
    (attributeName === "poster" || attributeName === "src")
  )
  {
    return true;
  }

  return false;
}

function isSafeUrlList(
  element: Element,
  attributeName: string,
  value: string,
): boolean
{
  const separator = attributeName === "ping" ? /\s+/ : /,/;
  const candidates = value.trim().split(separator).filter(Boolean);
  return candidates.every((candidate) =>
  {
    const url = attributeName === "ping"
      ? candidate
      : candidate.trim().split(/\s+/)[0];
    return isSafeUrl(element, attributeName, url);
  });
}

function isEventAttribute(name: string): boolean
{
  return /^on/i.test(name);
}

function isNonPrimitive(value: unknown): boolean
{
  return value !== null && (
    typeof value === "object" || typeof value === "function"
  );
}

function splitStyleDeclarations(source: string): string[]
{
  const declarations: string[] = [];
  let start = 0;
  let quote = "";
  let escaped = false;
  let parentheses = 0;
  let comment = false;

  for (let i = 0; i < source.length; i++)
  {
    const char = source[i];
    const next = source[i + 1];

    if (comment)
    {
      if (char === "*" && next === "/")
      {
        comment = false;
        i++;
      }
      continue;
    }
    if (quote)
    {
      if (escaped)
      {
        escaped = false;
      }
      else if (char === "\\")
      {
        escaped = true;
      }
      else if (char === quote)
      {
        quote = "";
      }
      continue;
    }
    if (char === "/" && next === "*")
    {
      comment = true;
      i++;
      continue;
    }
    if (char === "'" || char === "\"")
    {
      quote = char;
      continue;
    }
    if (char === "(") parentheses++;
    else if (char === ")" && parentheses > 0) parentheses--;
    else if (char === ";" && parentheses === 0)
    {
      declarations.push(source.slice(start, i));
      start = i + 1;
    }
  }

  declarations.push(source.slice(start));
  return declarations;
}

function styleDeclarationColon(source: string): number
{
  let quote = "";
  let escaped = false;
  let parentheses = 0;

  for (let i = 0; i < source.length; i++)
  {
    const char = source[i];
    if (quote)
    {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === "'" || char === "\"")
    {
      quote = char;
    }
    else if (char === "(")
    {
      parentheses++;
    }
    else if (char === ")" && parentheses > 0)
    {
      parentheses--;
    }
    else if (char === ":" && parentheses === 0)
    {
      return i;
    }
  }

  return -1;
}

function isSafeDynamicStyleValue(value: unknown): value is string | number
{
  if (
    typeof value !== "string" &&
    (
      typeof value !== "number" ||
      !Number.isFinite(value)
    )
  )
  {
    return false;
  }
  const text = String(value);
  if (
    /[\u0000-\u001f\u007f\\;]/.test(text) ||
    /[{}]/.test(text) ||
    /\/\*|\*\//.test(text) ||
    /!\s*important/i.test(text)
  )
  {
    return false;
  }
  return true;
}

function isSafeRenderedStyleValue(value: string): boolean
{
  if (!isSafeDynamicStyleValue(value)) return false;
  const compact = value.toLowerCase();
  return !(
    /(?:javascript|vbscript|data|blob|file|https?|ftp)\s*:/.test(compact) ||
    /(?:^|[^\w-])\/\//.test(compact) ||
    /(?:url|src|image|image-set|cross-fade|paint|var|attr)\s*\(/.test(compact) ||
    /expression\s*\(|progid\s*:|-moz-binding|\bbehavior\b|@/.test(compact)
  );
}

function tokenizeStyleTemplate(template: string): string
{
  let index = 0;
  return template.replace(
    /\{[^}]+\}/g,
    () => `\uE000${index++}\uE001`,
  );
}

function setBoundStyle(
  element: Element,
  template: string,
  values: readonly unknown[],
): void
{
  const style = (element as HTMLElement).style;
  if (!style)
  {
    warnBlocked(
      element,
      "style",
      "the target element does not support inline CSS",
    );
    return;
  }

  style.cssText = "";
  for (const declaration of splitStyleDeclarations(tokenizeStyleTemplate(template)))
  {
    const colon = styleDeclarationColon(declaration);
    if (colon < 0)
    {
      if (STYLE_BINDING_TOKEN.test(declaration))
      {
        warnBlocked(
          element,
          "style",
          "style bindings require an authored property-value declaration",
        );
      }
      STYLE_BINDING_TOKEN.lastIndex = 0;
      continue;
    }

    const property = declaration.slice(0, colon).trim();
    const rawValue = declaration.slice(colon + 1).trim();
    if (!property || !rawValue) continue;
    if (STYLE_BINDING_TOKEN.test(property))
    {
      STYLE_BINDING_TOKEN.lastIndex = 0;
      warnBlocked(
        element,
        "style",
        "CSS property names cannot be data-bound",
      );
      continue;
    }
    STYLE_BINDING_TOKEN.lastIndex = 0;

    const important = /\s*!\s*important\s*$/i.exec(rawValue);
    const valueTemplate = (
      important ? rawValue.slice(0, important.index) : rawValue
    ).trim();
    let unsafe = false;
    let dynamic = false;
    const rendered = valueTemplate.replace(
      STYLE_BINDING_TOKEN,
      (_match, indexText: string) =>
      {
        dynamic = true;
        const index = Number(indexText);
        const value = values[index];
        if (index >= values.length || !isSafeDynamicStyleValue(value))
        {
          unsafe = true;
          return "";
        }
        return String(value);
      },
    );

    const normalizedProperty = property.toLowerCase();
    if (dynamic && (
      property.startsWith("--") ||
      normalizedProperty === "-moz-binding" ||
      normalizedProperty.endsWith("behavior") ||
      unsafe ||
      !isSafeRenderedStyleValue(rendered)
    ))
    {
      warnBlocked(
        element,
        "style",
        `unsafe dynamic value for CSS property "${property}"`,
      );
      continue;
    }

    style.setProperty(
      property,
      rendered,
      important ? "important" : "",
    );
  }
}

export function isPureAttributeBinding(
  descriptor: BindingDescriptor,
): boolean
{
  if (!descriptor.isAttribute || !descriptor.attributeName) return false;
  if (descriptor.bindings.length !== 1) return false;
  const trimmed = descriptor.original.trim();
  if (!/^\{[\s\S]*\}$/.test(trimmed)) return false;
  return trimmed.slice(1, -1).trim() === descriptor.bindings[0].raw.trim();
}

/**
 * Writes a data binding to an attribute without treating untrusted values as
 * code, markup, or a non-HTTP URL scheme. Style bindings are limited to
 * declaration values from an authored template and written through CSSOM.
 */
export function setBoundAttribute(
  element: Element,
  attributeName: string,
  value: unknown,
  options: BoundAttributeOptions = {},
): void
{
  const { pureBinding = false, template, values } = options;
  const name = attributeName.toLowerCase();

  if (isEventAttribute(name))
  {
    blockAttribute(
      element,
      attributeName,
      "event-handler bindings are compiled from authored template code only",
    );
    return;
  }

  if (name === "srcdoc")
  {
    replaceAttribute(
      element,
      attributeName,
      "",
      "srcdoc accepts a complete HTML document",
    );
    return;
  }

  if (name === "style")
  {
    if (template !== undefined && values !== undefined)
    {
      setBoundStyle(element, template, values);
    }
    else
    {
      blockAttribute(
        element,
        attributeName,
        "style bindings require an authored declaration template",
      );
    }
    return;
  }

  if (
    element.tagName === "META" &&
    name === "content" &&
    element.getAttribute("http-equiv")?.trim().toLowerCase() === "refresh"
  )
  {
    blockAttribute(
      element,
      attributeName,
      "meta refresh can navigate to an untrusted URL",
    );
    return;
  }

  if (
    pureBinding &&
    isNonPrimitive(value) &&
    element.localName.includes("-") &&
    !BLOCKED_CUSTOM_PROPERTY_NAMES.has(name)
  )
  {
    element.removeAttribute(attributeName);
    Reflect.set(element, attributeName, value);
    return;
  }

  let stringValue: string;
  if (pureBinding && isNonPrimitive(value))
  {
    try
    {
      const serialized = JSON.stringify(value);
      if (serialized === undefined)
      {
        blockAttribute(
          element,
          attributeName,
          "the bound value cannot be represented as an attribute",
        );
        return;
      }
      stringValue = serialized;
    }
    catch
    {
      blockAttribute(
        element,
        attributeName,
        "the bound object cannot be serialized",
      );
      return;
    }
  }
  else
  {
    stringValue = String(value ?? "");
  }

  if (
    URL_ATTRIBUTES.has(name) &&
    !isSafeUrl(element, name, stringValue)
  )
  {
    const reason = `unsafe "${normalizedScheme(stringValue)}:" URL scheme`;
    if (element.tagName === "IFRAME" && name === "src")
    {
      replaceAttribute(element, attributeName, "about:blank", reason);
    }
    else
    {
      blockAttribute(element, attributeName, reason);
    }
    return;
  }

  if (
    URL_LIST_ATTRIBUTES.has(name) &&
    !isSafeUrlList(element, name, stringValue)
  )
  {
    blockAttribute(
      element,
      attributeName,
      "unsafe URL in a URL-list attribute",
    );
    return;
  }

  if (BOOLEAN_ATTRIBUTES.has(name))
  {
    if (value) element.setAttribute(attributeName, "");
    else element.removeAttribute(attributeName);
    return;
  }

  if (value === null || value === undefined)
  {
    element.removeAttribute(attributeName);
    return;
  }

  element.setAttribute(attributeName, stringValue);
}
