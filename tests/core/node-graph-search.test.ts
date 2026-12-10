import { describe, expect, it } from "vitest";

import { summarizeNodeGraphSearch } from "../../src/core/node-graph-search";

const candidates = [
  { label: "财务", path: "财务" },
  { label: "垃圾费", path: "财务/垃圾费" },
  { label: "财务制度", path: "工作/财务制度" },
];

describe("Node Graph search ranking", () => {
  it("prefers an exact label over descendant path matches", () => {
    const summary = summarizeNodeGraphSearch(candidates, "财务");
    expect([...summary.bestPaths]).toEqual(["财务"]);
    expect(summary.first).toMatchObject({ path: "财务", rank: 0 });
  });

  it("orders every match by rank, label and path and marks the best ties", () => {
    const extra = [
      { label: "财务", path: "工作/财务" },
      { label: "年度财务", path: "年度财务" },
    ];
    const summary = summarizeNodeGraphSearch([...extra, ...candidates], " 财务 ");
    expect(summary.matches.map(({ path, rank }) => [path, rank])).toEqual([
      ["工作/财务", 0], ["财务", 0], ["工作/财务制度", 1], ["年度财务", 2], ["财务/垃圾费", 4],
    ]);
    expect(summary.first).toBe(summary.matches[0]);
    expect([...summary.bestPaths]).toEqual(["工作/财务", "财务"]);
  });
});
