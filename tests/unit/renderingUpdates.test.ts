import { describe, expect, it, vi } from "vitest";
import { renderLoops, scanDirectives } from "../../src/core/directives/directiveProcessor";
import { loadTemplate } from "../../src/core/html/htmlparser";
import { createReactiveArray, snapshotLoopItems } from "../../src/core/js/reactivity";
import { createExpressionEvaluator, loadScripts } from "../../src/core/js/scriptParser";

function mountLoop(markup: string) {
  const host = document.createElement("div");
  host.innerHTML = markup;
  const { loops } = scanDirectives(host);
  const evaluate = createExpressionEvaluator();
  const render = (state: Record<string, unknown>) => renderLoops(loops, state, evaluate);
  return { host, render };
}

describe("loop reconciliation", () => {
  it("retains keyed nodes across mixed edits and never moves ordered survivors", () => {
    const { host, render } = mountLoop(
      '<i></i><for each="(row, i) in rows" key="row.id"><b>{i}:{row.id}</b></for><u></u>',
    );
    const head = host.firstElementChild;
    const tail = host.lastElementChild;
    const renderIds = (ids: number[]) => {
      const old = new Map(Array.from(host.querySelectorAll("b"), el =>
        [Number(el.textContent!.split(":")[1]), el] as const));
      render({ rows: ids.map(id => ({ id })) });
      const nodes = Array.from(host.querySelectorAll("b"));
      expect(nodes.map(el => el.textContent)).toEqual(ids.map((id, i) => i + ":" + id));
      expect(host.firstElementChild).toBe(head);
      expect(host.lastElementChild).toBe(tail);
      ids.forEach((id, i) => {
        if (old.has(id)) expect(nodes[i]).toBe(old.get(id));
      });
    };
    renderIds([1, 2, 3, 4, 5]);
    const place = vi.spyOn(host, "insertBefore");
    renderIds([1, 2, 3, 4, 5]);
    renderIds([1, 2, 4, 5]);
    expect(place).not.toHaveBeenCalled();
    renderIds([1, 2, 3, 4, 5]);
    expect(place).toHaveBeenCalledTimes(1);
    renderIds([1, 4, 8, 2, 5]);
    renderIds([8, 2, 1, 4]);
    renderIds([7, 8, 2, 1, 4, 9]);
    renderIds([9, 4, 1, 2, 8, 7]);
    renderIds([]);
    renderIds([3]);
  });

  it("reads current data and state even when every row reference is unchanged", () => {
    const { host, render } = mountLoop(
      '<for each="row in rows" key="row.id"><p title="{prefix}-{row.name}">{row.name}</p></for>',
    );
    const rows = createReactiveArray([{ id: 1, name: "a" }, { id: 2, name: "b" }], vi.fn());
    render({ rows, prefix: "one" });
    const first = host.firstElementChild!;
    rows[0].name = "new";
    render({ rows, prefix: "two" });
    expect(first.textContent).toBe("new");
    expect(first.getAttribute("title")).toBe("two-new");
    rows.reverse();
    render({ rows, prefix: "three" });
    expect(host.lastElementChild).toBe(first);
    expect(first.getAttribute("title")).toBe("three-new");
  });

  it("keeps outer scope and index current in nested handlers on keyed reuse", () => {
    const { host, render } = mountLoop(
      '<for each="(group, i) in groups" key="group.id"><section>' +
      '<for each="entry in group.items" key="entry.id">' +
      '<button onclick="pick(group.name, entry.id, i)">{group.name}</button>' +
      '</for></section></for>',
    );
    const pick = vi.fn();
    const group = { id: 1, name: "A", items: [{ id: 5 }] };
    render({ groups: [group], pick });
    const button = host.querySelector("button")!;
    render({ groups: [{ id: 2, items: [] }, { ...group, name: "B" }], pick });
    expect(host.querySelector("button")).toBe(button);
    button.click();
    expect(pick).toHaveBeenCalledWith("B", 5, 1);
  });

  it("does not leave orphaned rows when duplicate keys disappear", () => {
    const { host, render } = mountLoop('<for each="r in rows" key="r.id"><b>{r.id}</b></for>');
    render({ rows: [{ id: 1 }, { id: 1 }] });
    render({ rows: [{ id: 2 }] });
    expect(host.textContent).toBe("2");
  });

  it("keeps nested arrays reactive and honors custom iterators", () => {
    const changed = vi.fn();
    const rows = createReactiveArray([[1]], changed);
    const [nested] = snapshotLoopItems(rows) as number[][];
    nested.push(2);
    expect(changed).toHaveBeenCalledOnce();
    expect(rows[0]).toEqual([1, 2]);

    const values = createReactiveArray([1, 2], vi.fn());
    const getter = vi.fn(() => function* (this: number[]) {
      expect(this).toBe(values);
      yield this[1];
    });
    Object.defineProperty(values, Symbol.iterator, { get: getter });
    expect(snapshotLoopItems(values)).toEqual([2]);
    expect(getter).toHaveBeenCalledOnce();
    expect(snapshotLoopItems(new Set([3, 4]))).toEqual([3, 4]);
  });
});

describe("ordinary bindings", () => {
  it("joins authored text and attribute segments without reinterpreting data", async () => {
    const host = document.createElement("div");
    const { bindings } = loadTemplate(host,
      '<p title="{ first } / {person.name}">{first} {person.name} {first} {count + 1}</p>');
    const state = await loadScripts(host, [], bindings, {
      first: "$&{person.name}", person: { name: "Ada" }, count: 1,
    });
    const p = host.querySelector("p")!;
    expect(p.textContent).toBe("$&{person.name} Ada $&{person.name} 2");
    expect(p.title).toBe("$&{person.name} / Ada");
    (state.person as { name: string }).name = "Grace";
    expect(p.title).toBe("$&{person.name} / Grace");
    state.first = "Hi";
    expect(p.textContent).toBe("Hi Grace Hi 2");
  });

  it("avoids writing unchanged text and preserves function evaluation", async () => {
    const host = document.createElement("div");
    const { bindings } = loadTemplate(host, "<p>{format(count)}</p>");
    const format = vi.fn((n: number) => Math.floor(n / 10));
    const state = await loadScripts(host, [], bindings, { count: 11, format });
    const text = host.querySelector("p")!.firstChild!;
    const observer = new MutationObserver(() => {});
    observer.observe(text, { characterData: true });
    state.count = 12;
    expect(format).toHaveBeenLastCalledWith(12);
    expect(observer.takeRecords()).toHaveLength(0);
    state.count = 20;
    expect(text.textContent).toBe("2");
    observer.disconnect();
  });
});
