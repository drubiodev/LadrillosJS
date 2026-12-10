import
{
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createWebComponentClass } from "../../src/core/component/webcomponent";
import { parseComponent } from "../../src/core/component/extract";

let tagSequence = 0;

const nextTag = (prefix: string): string =>
  `${prefix}-${++tagSequence}`;

async function mount(source: string, prefix = "secure-bindings"):
  Promise<{ element: HTMLElement; root: ShadowRoot }>
{
  const tagName = nextTag(prefix);
  const component = await parseComponent(source, tagName);
  customElements.define(tagName, createWebComponentClass(component, true));

  const element = document.createElement(tagName);
  const ready = new Promise<void>((resolve) =>
  {
    element.addEventListener("ladrillos:ready", () => resolve(), {
      once: true,
    });
  });
  document.body.appendChild(element);
  await ready;

  return {
    element,
    root: (element as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot,
  };
}

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 25));

afterEach(() =>
{
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("dynamic attribute binding security", () =>
{
  it("blocks executable attribute contexts on initial render", async () =>
  {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const payload = "globalThis.__unsafeAttributeExecuted = true";
    const { element, root } = await mount(`
      <a id="relative" href="{relativeUrl}">relative</a>
      <a id="mail" href="{mailUrl}">mail</a>
      <a id="unsafe" href="{unsafeUrl}">unsafe</a>
      <iframe id="frame" srcdoc="{documentHtml}"></iframe>
      <div
        id="styled"
        style="background-color: {safeColor}; width: {safeWidth}px"
      ></div>
      <div id="whole-style" style="{styles}"></div>
      <div id="unsafe-style" style="background-color: {unsafeStyle}"></div>
      <div id="variable-style" style="color: {variableStyle}"></div>
      <div id="custom-style" style="--accent: {safeColor}"></div>
      <div id="bound-style-property" style="{styleProperty}: red"></div>
      <div id="expression-style" style="width: {expressionStyle}"></div>
      <button id="dynamic-event" onclick="{handlerSource}">go</button>
      <img id="safe-image" src="{safeImage}">
      <img id="svg-image" src="{svgImage}">
      <img id="unsafe-srcset" srcset="{sources}">
      <script>
        let relativeUrl = "/account";
        let mailUrl = "mailto:test@example.com";
        let unsafeUrl = "java\\tscript:alert(1)";
        let documentHtml = "<script>${payload}<\\/script>";
        let safeColor = "#22c55e";
        let safeWidth = 24;
        let styles = "background:url(javascript:alert(1))";
        let unsafeStyle = "red; background-image:url(https://attacker.test/a)";
        let variableStyle = "var(--theme-color)";
        let styleProperty = "background-image";
        let expressionStyle = "expression(alert(1))";
        let handlerSource = ${JSON.stringify(payload)};
        let safeImage = "data:image/png;base64,iVBORw0KGgo=";
        let svgImage = "data:image/svg+xml,<svg onload=alert(1)>";
        let sources = "https://example.com/safe.png 1x, javascript:alert(1) 2x";
      </script>
    `);

    expect(root.querySelector("#relative")!.getAttribute("href"))
      .toBe("/account");
    expect(root.querySelector("#mail")!.getAttribute("href"))
      .toBe("mailto:test@example.com");
    expect(root.querySelector("#safe-image")!.getAttribute("src"))
      .toBe("data:image/png;base64,iVBORw0KGgo=");
    const styled = root.querySelector("#styled") as HTMLElement;
    expect(styled.style.getPropertyValue("background-color"))
      .toBe("#22c55e");
    expect(styled.style.getPropertyValue("width")).toBe("24px");
    expect(
      (root.querySelector("#whole-style") as HTMLElement).style.cssText,
    ).toBe("");
    expect(
      (root.querySelector("#unsafe-style") as HTMLElement).style.cssText,
    ).toBe("");
    for (const id of [
      "variable-style",
      "custom-style",
      "bound-style-property",
      "expression-style",
    ])
    {
      expect(
        (root.querySelector(`#${id}`) as HTMLElement).style.cssText,
      ).toBe("");
    }

    for (const selector of [
      "#unsafe",
      "#dynamic-event",
      "#svg-image",
      "#unsafe-srcset",
    ])
    {
      const unsafe = root.querySelector(selector)!;
      expect(unsafe.hasAttribute(
        unsafe.tagName === "DIV"
            ? "style"
            : unsafe.tagName === "BUTTON"
              ? "onclick"
              : unsafe.tagName === "IMG"
                ? unsafe.id === "unsafe-srcset"
                  ? "srcset"
                  : "src"
                : "href",
      )).toBe(false);
    }
    expect(root.querySelector("#frame")!.getAttribute("srcdoc")).toBe("");

    (root.querySelector("#dynamic-event") as HTMLButtonElement).click();
    expect((globalThis as any).__unsafeAttributeExecuted).toBeUndefined();
    element.remove();
    delete (globalThis as any).__unsafeAttributeExecuted;
  });

  it("blocks unsafe values introduced by reactive updates", async () =>
  {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { element, root } = await mount(`
      <a id="link" href="{target}" style="color: {textColor}">open</a>
      <button id="poison" onclick="poison()">poison</button>
      <script>
        let target = "/safe";
        let textColor = "#22c55e";
        function poison() {
          target = "javascript:alert(1)";
          textColor = "url(https://attacker.test/a)";
        }
      </script>
    `);

    expect(root.querySelector("#link")!.getAttribute("href")).toBe("/safe");
    expect(
      (root.querySelector("#link") as HTMLElement).style.color,
    ).toBe("#22c55e");
    (root.querySelector("#poison") as HTMLButtonElement).click();
    await settle();

    expect(root.querySelector("#link")!.hasAttribute("href")).toBe(false);
    expect(
      (root.querySelector("#link") as HTMLElement).style.color,
    ).toBe("");
    element.remove();
  });

  it("applies the same URL policy to creation and reuse of loop rows", async () =>
  {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { element, root } = await mount(`
      <for each="item in items">
        <a
          class="loop-link"
          href="{item.url}"
          style="color: {item.color}"
        >{item.label}</a>
      </for>
      <button
        id="replace"
        onclick="replaceItems()"
      >replace</button>
      <script>
        let items = [{ label: "safe", url: "/safe", color: "#22c55e" }];
        function replaceItems() {
          items = [{
            label: "unsafe",
            url: "javascript:alert(1)",
            color: "red; background:url(https://attacker.test/a)",
          }];
        }
      </script>
    `);

    const first = root.querySelector(".loop-link")!;
    expect(first.getAttribute("href")).toBe("/safe");
    expect((first as HTMLElement).style.color).toBe("#22c55e");

    (root.querySelector("#replace") as HTMLButtonElement).click();
    await settle();

    const replaced = root.querySelector(".loop-link") as HTMLElement;
    expect(replaced.hasAttribute("href")).toBe(false);
    expect(replaced.style.color).toBe("");
    element.remove();
  });

  it("keeps typed pure bindings on custom elements only", async () =>
  {
    const childTag = nextTag("secure-child");
    class SecureChild extends HTMLElement
    {
      items: unknown[] = [];
    }
    customElements.define(childTag, SecureChild);
    const { element, root } = await mount(`
      <${childTag} id="child" items="{items}"></${childTag}>
      <div id="plain" data-record="{record}"></div>
      <script>
        let items = [{ id: 1 }];
        let record = { marker: "record" };
      </script>
    `);

    const child = root.querySelector("#child") as SecureChild;
    expect(child.items).toEqual([{ id: 1 }]);
    expect(child.hasAttribute("items")).toBe(false);
    expect(
      root.querySelector("#plain")!.getAttribute("data-record"),
    ).toBe(JSON.stringify({ marker: "record" }));

    element.remove();
  });
});
