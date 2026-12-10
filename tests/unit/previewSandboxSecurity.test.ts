// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

const read = (file: string): string =>
  readFileSync(join(root, file), "utf8");

describe("preview iframe sandboxes", () =>
{
  for (const file of [
    "samples/repl/components/preview/index.html",
    "samples/monaco-editor/components/monaco-editor/index.html",
  ])
  {
    it(`${file} permits scripts without parent-origin privileges`, () =>
    {
      const source = read(file);
      expect(source).toMatch(/sandbox="allow-scripts"/);
      expect(source).not.toMatch(
        /sandbox="[^"]*(?:allow-same-origin|allow-forms|allow-modals)/,
      );
      expect(source).toContain('referrerpolicy="no-referrer"');
    });
  }

  it("validates preview messages against the expected frame window", () =>
  {
    expect(
      read("samples/repl/components/preview/preview.js"),
    ).toContain("e.source !== $refs.frame.contentWindow");
    expect(
      read("samples/monaco-editor/components/monaco-editor/monaco-editor.js"),
    ).toContain("e.source !== refs.frame.contentWindow");
  });
});
