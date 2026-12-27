import { describe, expect, it } from "vitest";
import { formatAnswer } from "./formatAnswer";
import type { Citation } from "../shared/types";

describe("formatAnswer", () => {
  it("parses a plain sentence as a single paragraph", () => {
    const blocks = formatAnswer("Hello there.", []);
    expect(blocks).toEqual([{ kind: "paragraph", content: [{ kind: "text", value: "Hello there." }] }]);
  });

  it("parses **bold** spans within a line", () => {
    const blocks = formatAnswer("This is **important** text.", []);
    expect(blocks).toEqual([
      {
        kind: "paragraph",
        content: [
          { kind: "text", value: "This is " },
          { kind: "bold", value: "important" },
          { kind: "text", value: " text." },
        ],
      },
    ]);
  });

  it("groups consecutive '* ' lines into one bullets block", () => {
    const blocks = formatAnswer("* first\n* second\n* third", []);
    expect(blocks).toEqual([
      {
        kind: "bullets",
        items: [
          [{ kind: "text", value: "first" }],
          [{ kind: "text", value: "second" }],
          [{ kind: "text", value: "third" }],
        ],
      },
    ]);
  });

  it("starts a new bullets block after a blank line breaks the run", () => {
    const blocks = formatAnswer("* one\n\n* two", []);
    expect(blocks).toEqual([
      { kind: "bullets", items: [[{ kind: "text", value: "one" }]] },
      { kind: "bullets", items: [[{ kind: "text", value: "two" }]] },
    ]);
  });

  it("does not treat headers, numbered lists, or nested bullets as anything special", () => {
    const blocks = formatAnswer("# Not a heading\n1. Not a numbered item", []);
    expect(blocks).toEqual([
      { kind: "paragraph", content: [{ kind: "text", value: "# Not a heading" }] },
      { kind: "paragraph", content: [{ kind: "text", value: "1. Not a numbered item" }] },
    ]);
  });

  it("resolves citation brackets inline alongside bold text", () => {
    const citations: Citation[] = [{ id: "1", label: "Policy X > cl. 1", snippet: "", url: "" }];
    const blocks = formatAnswer("A **bold** claim [Policy X > cl. 1].", citations);
    // The trailing period is moved in front of the citation marker.
    expect(blocks).toEqual([
      {
        kind: "paragraph",
        content: [
          { kind: "text", value: "A " },
          { kind: "bold", value: "bold" },
          { kind: "text", value: " claim. " },
          { kind: "citation", label: "Policy X > cl. 1", citation: citations[0], markerNumber: 1 },
        ],
      },
    ]);
  });

  it("returns an empty block list for an empty answer", () => {
    expect(formatAnswer("", [])).toEqual([]);
  });

  it("never emits raw HTML for user/model text — output is always a data node", () => {
    const blocks = formatAnswer("<img src=x onerror=alert(1)>", []);
    const text = (blocks[0] as { content: { kind: string; value?: string }[] }).content[0];
    expect(text).toEqual({ kind: "text", value: "<img src=x onerror=alert(1)>" });
  });
});
