import { describe, expect, it } from "vitest";
import { matchCitations } from "./citationMatcher";
import type { Citation } from "../shared/types";

const citation = (id: string, label: string): Citation => ({ id, label, snippet: "", url: "" });

describe("matchCitations", () => {
  it("returns plain text unchanged when there are no brackets", () => {
    expect(matchCitations("no citations here", [])).toEqual([{ kind: "text", value: "no citations here" }]);
  });

  it("matches a bracketed label to its citation and numbers it by array position", () => {
    const citations = [citation("a", "Policy A > cl. 1"), citation("b", "Policy B > cl. 2")];
    const tokens = matchCitations("See [Policy B > cl. 2] for details.", citations);
    expect(tokens).toEqual([
      { kind: "text", value: "See " },
      { kind: "citation", label: "Policy B > cl. 2", citation: citations[1], markerNumber: 2 },
      { kind: "text", value: " for details." },
    ]);
  });

  it("leaves a bracket unmatched when no citation has that exact label (one-sided gap)", () => {
    const tokens = matchCitations("A claim [Nonexistent Policy > cl. 9].", []);
    expect(tokens).toEqual([
      { kind: "text", value: "A claim " },
      { kind: "citation", label: "Nonexistent Policy > cl. 9", citation: undefined, markerNumber: undefined },
      { kind: "text", value: "." },
    ]);
  });

  it("requires an exact match, not a substring", () => {
    const citations = [citation("a", "Policy A > cl. 1")];
    const tokens = matchCitations("[Policy A]", citations);
    // toEqual, not toMatchObject: an unmatched token omits these keys entirely.
    expect(tokens[0]).toEqual({ kind: "citation", label: "Policy A", citation: undefined, markerNumber: undefined });
  });

  it("handles multiple citations in one line, each numbered independently", () => {
    const citations = [citation("a", "First"), citation("b", "Second")];
    const tokens = matchCitations("[First] and [Second]", citations);
    expect(tokens.filter((t) => t.kind === "citation").map((t) => t.markerNumber)).toEqual([1, 2]);
  });

  it("splits a comma-joined bracket only when every part matches a citation", () => {
    const citations = [citation("a", "First"), citation("b", "Second")];
    expect(matchCitations("[First, Second]", citations)).toEqual([
      { kind: "citation", label: "First", citation: citations[0], markerNumber: 1 },
      { kind: "citation", label: "Second", citation: citations[1], markerNumber: 2 },
    ]);
    expect(matchCitations("[First, Missing]", citations)).toEqual([
      { kind: "citation", label: "First, Missing" },
    ]);
  });
});
