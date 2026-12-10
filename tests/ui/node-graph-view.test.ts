import { readFileSync } from "node:fs";

import { Menu } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { NodeGraphIndexRecord, NodeGraphIndexSnapshot } from "../../src/core/node-graph-index-snapshot";
import { defaultNodeGraphCamera, projectNodeGraph3D, type NodeGraphCamera, type NodeGraphPoint3D } from "../../src/core/node-graph-3d";
import type { NodeGraphSettings, NodeVisual } from "../../src/core/types";
import { DEFAULT_NODE_GRAPH_SETTINGS } from "../../src/shared/settings";
import { FolderNodeGraphView } from "../../src/ui/node-graph-view";
import { setLanguage, t } from "../../src/ui/i18n";
import { Scope as MockScope } from "../mocks/obsidian";
import type { NodeGraphCanvasRenderer } from "../../src/ui/node-graph-canvas-renderer";
import { Window } from "happy-dom";

const FALLBACK: NodeVisual = { accent: null, inheritedFrom: null, kind: "fallback", value: "folder" };
const openViews: FolderNodeGraphView[] = [];

afterEach(async () => {
  for (const view of openViews.splice(0)) await view.onClose();
  setLanguage("auto");
});

describe("Node Graph progressive view", () => {
  it("keeps keyboard focus on graph controls when their actions redraw the scene", async () => {
    const { view } = await graphViewFixture();
    document.body.append(view.contentEl);
    try {
      const links = view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")!;
      const dimension = [...view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")].find((button) => button.textContent === "3D")!;
      for (const button of [links, dimension]) {
        button.focus();
        button.click();
        expect(document.activeElement).toBe(button);
      }
      expect(view.getState()).toMatchObject({ dimension: "3d", showLinks: true });
    } finally { view.contentEl.remove(); }
  });
  it("refreshes the host tab title without resetting search, scope or the viewport", async () => {
    const { view } = await graphViewFixture();
    document.body.append(view.containerEl);
    try {
      view.setGraphScope({ mode: "subtree", rootPath: "Work" });
      const input = searchInput(view);
      input.value = "Work";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const surface = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll")!;
      surface.scrollLeft = 37;
      surface.scrollTop = 29;
      const state = view.getState();
      let hostTitle = view.getDisplayText();
      Object.assign(view.leaf, {
        getViewState: () => ({ type: view.getViewType(), state }),
        getEphemeralState: () => ({}),
        setViewState: async (value: { state: unknown }) => {
          await view.setState(value.state, { history: false });
          hostTitle = view.getDisplayText();
        },
      });
      setLanguage("ru");
      await view.refreshLocalizedTitle();
      expect(hostTitle).toBe(view.getDisplayText());
      expect(hostTitle).toBe("Граф узлов");
      expect(view.contentEl.lang).toBe("ru");
      setLanguage("ar");
      await view.refreshLocalizedTitle();
      expect(view.contentEl.lang).toBe("ar");
      expect(view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-toolbar")!.dir).toBe("rtl");
      expect(searchInput(view).value).toBe("Work");
      expect(view.getState()).toEqual(state);
      const refreshed = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll")!;
      expect(refreshed.scrollLeft).toBe(37);
      expect(refreshed.scrollTop).toBe(29);
    } finally { view.containerEl.remove(); }
  });

  it("keeps the range root independent from selection and names the next scope action", async () => {
    const { view } = await graphViewFixture();
    nodeBody(view, "Work").click();
    scopeButton(view, "subtree").click();
    expect(scopeButton(view, "subtree").disabled).toBe(true);
    expect(scopeButton(view, "subtree").hasAttribute("aria-pressed")).toBe(false);
    nodeBody(view, "Work/A").click();
    expect(view.getState()).toMatchObject({ focus: "Work/A", scope: { mode: "subtree", rootPath: "Work" } });
    expect(view.contentEl.querySelector(".folder-nodes-node-graph-scope-path")?.textContent).toBe("Current scope: Work's subtree");
    expect(scopeButton(view, "subtree").disabled).toBe(false);
    expect(scopeButton(view, "subtree").getAttribute("aria-label")).toBe("View A's subtree");
    scopeButton(view, "subtree").click();
    expect(view.getState()).toMatchObject({ scope: { mode: "subtree", rootPath: "Work/A" } });
    scopeButton(view, "local").click();
    expect(scopeButton(view, "local").disabled).toBe(true);
    nodeBody(view, "Work/A/One").click();
    expect(scopeButton(view, "local").disabled).toBe(false);
    expect(view.getState()).toMatchObject({ scope: { mode: "local", rootPath: "Work/A" } });
  });

  it("selects icon, toggle and context-menu targets and exposes explicit branch actions", async () => {
    const { view, onNodeMenu, openFolderNode } = await graphViewFixture();
    graphNode(view, "Work").querySelector<HTMLButtonElement>(".folder-nodes-node-graph-node-icon-handle")?.click();
    expect(view.getState()).toMatchObject({ focus: "Work" });
    expandHandle(view, "Personal").click();
    expect(view.getState()).toMatchObject({ focus: "Personal" });
    graphNode(view, "Work").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(view.getState()).toMatchObject({ focus: "Work" });
    const menu = new Menu();
    const contribute = onNodeMenu.mock.calls.at(-1)?.[2] as (menu: Menu) => void;
    contribute(menu);
    const items = (menu as unknown as MockMenu).items;
    items.find((item) => item.title === "Expand this branch")?.click?.();
    expect(visiblePaths(view)).toContain("Work/A/One/Deep");
    items.find((item) => item.title === "Expand this branch")?.click?.();
    expect(visiblePaths(view)).toContain("Work/A/One/Deep");
    items.find((item) => item.title === "Collapse this branch")?.click?.();
    expect(visiblePaths(view)).not.toContain("Work/A");
    expect(visiblePaths(view)).toContain("Personal/Home");
    expect(openFolderNode).not.toHaveBeenCalled();
  });

  it.each(["2d", "3d", "canvas"] as const)("opens the selected-node move menu from the %s toolbar", async (mode) => {
    const dependencies = graphViewDependencies(nodeGraphSnapshot(), {
      ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS),
      defaultDimension: mode === "3d" ? "3d" : "2d",
      largeGraphThreshold: mode === "canvas" ? 1 : 500,
    });
    const onMoveMenu = vi.fn();
    const view = new FolderNodeGraphView({ app: dependencies.app } as never, dependencies.service, { ...dependencies.options, onMoveMenu });
    openViews.push(view);
    await view.onOpen();
    const button = view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-move-button")!;
    expect(button.disabled).toBe(true);
    view.setFocus("");
    expect(button.disabled).toBe(true);
    view.setFocus("Work");
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-description")).toBe("Move or reorder Work.");
    button.click();
    expect(onMoveMenu).toHaveBeenLastCalledWith(button, "Work");
    view.setFocus("Personal");
    button.click();
    expect(onMoveMenu).toHaveBeenLastCalledWith(button, "Personal");
  });

  it("restores the keyboard toggle and keeps fitted viewport state across branch redraws", async () => {
    const { view } = await graphViewFixture();
    document.body.append(view.contentEl);
    try {
      const surface = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
      const canvas = surface?.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
      if (surface == null || canvas == null) throw new Error("Missing graph surface");
      canvas.style.transform = "scale(0.7)";
      canvas.style.left = "80px";
      canvas.style.top = "60px";
      surface.scrollTop = 32;
      surface.scrollLeft = 25;
      expandHandle(view, "Work").focus();
      expandHandle(view, "Work").click();
      expect(document.activeElement).toBe(expandHandle(view, "Work"));
      expect(expandHandle(view, "Work").getAttribute("aria-expanded")).toBe("true");
      const next = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
      expect(next?.scrollTop).toBe(32);
      expect(next?.scrollLeft).toBe(25);
      expect(next?.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas")?.style.transform).toBe("scale(0.7)");
      expandHandle(view, "Work").click();
      expect(document.activeElement).toBe(expandHandle(view, "Work"));
      expect(view.getState()).toMatchObject({ focus: "Work" });
    } finally { view.contentEl.remove(); }
  });

  it("starts at one level with structure only and renders accessible sibling interaction zones", async () => {
    const fixture = await graphViewFixture();
    expectVisible(fixture.view, ["", "Work", "Personal"]);
    expect(fixture.view.contentEl.querySelectorAll("path.is-structure")).toHaveLength(2);
    expect(fixture.view.contentEl.querySelectorAll("path.is-link")).toHaveLength(0);
    expect(fixture.view.contentEl.querySelector(".folder-nodes-node-graph-link-summary")).toBeNull();

    const root = graphNode(fixture.view, "");
    const work = graphNode(fixture.view, "Work");
    expect(root.querySelector(".folder-nodes-node-graph-node-icon-handle svg")?.getAttribute("data-icon")).toBe("home");
    expect(work.querySelector(".folder-nodes-node-graph-node-icon-handle svg")?.getAttribute("data-icon")).toBe("folder");
    expect(work.tagName).toBe("DIV");
    expect(work.children[0]?.classList.contains("folder-nodes-node-graph-node-icon-handle")).toBe(true);
    expect(work.children[1]?.classList.contains("folder-nodes-node-graph-node-body")).toBe(true);
    expect(work.children[2]?.classList.contains("folder-nodes-node-graph-node-expand-handle")).toBe(true);
    const expand = expandHandle(fixture.view, "Work");
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    expect(expand.getAttribute("aria-label")).toContain("2");
    expect(expand.getAttribute("data-tooltip")).toContain("Alt");

    expect(scopeButton(fixture.view, "subtree").disabled).toBe(true);
    expect(scopeButton(fixture.view, "local").disabled).toBe(true);
    nodeBody(fixture.view, "Work").click();
    expect(scopeButton(fixture.view, "subtree").disabled).toBe(false);
    expect(scopeButton(fixture.view, "local").disabled).toBe(false);

    nodeBody(fixture.view, "Work").dispatchEvent(new KeyboardEvent("keydown", {
      bubbles: true, ctrlKey: true, key: "Enter",
    }));
    expect(fixture.openFolderNode).toHaveBeenCalledWith("Work", true);
    nodeBody(fixture.view, "Work").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(fixture.openFolderNode).toHaveBeenCalledWith("Work", false);
    work.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(fixture.onNodeMenu).toHaveBeenCalledWith(expect.any(MouseEvent), "Work", expect.any(Function));
  });

  it("keeps sibling bodies equal and extends branches in 2D and 3D", async () => {
    const snapshot = nodeGraphSnapshot();
    snapshot.records.set("Work/B", record(
      "Work/B",
      "A deliberately long sibling card title",
      "Work",
      "Work/B/B.md",
    ));
    const dependencies = graphViewDependencies(snapshot);
    const view = new FolderNodeGraphView(
      { app: dependencies.app } as never,
      dependencies.service,
      dependencies.options,
    );
    openViews.push(view);
    await view.onOpen();
    expandHandle(view, "Work").click();
    expandHandle(view, "Personal").click();

    expect(graphNode(view, "").style.width).toBe("214px");
    expect(graphNode(view, "Work").style.width).toBe("178px");
    expect(graphNode(view, "Personal").style.width).toBe("178px");
    expect(graphNode(view, "Work/A").style.width).toBe("254px");
    expect(graphNode(view, "Work/B").style.width).toBe("220px");
    expect(graphNode(view, "Personal/Home").style.width).toBe("144px");

    expandHandle(view, "Work/A").click();
    expect(graphNode(view, "Work/A").style.width).toBe("254px");
    const parentRight = Number.parseFloat(graphNode(view, "Work/A").style.left) + 254;
    expect(Number.parseFloat(graphNode(view, "Work/A/One").style.left) - parentRight).toBe(72);
    expandHandle(view, "Work/A").click();
    expect(graphNode(view, "Work/A").style.width).toBe("254px");

    const threeD = [...view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")]
      .find((button) => button.textContent === "3D");
    threeD?.click();
    expect(graphNode(view, "Work/A").style.getPropertyValue("--folder-nodes-node-graph-card-width")).toBe("254px");
    expect(graphNode(view, "Work/B").style.getPropertyValue("--folder-nodes-node-graph-card-width")).toBe("220px");
    expect(graphNode(view, "Personal/Home").style.getPropertyValue("--folder-nodes-node-graph-card-width")).toBe("144px");
  });

  it("matches touch handle geometry and leaves vertical card widths unchanged", async () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    try {
      const { view, settings } = await graphViewFixture();
      expandHandle(view, "Work").click();
      expect(view.contentEl.style.getPropertyValue("--folder-nodes-node-graph-handle-width")).toBe("44px");
      expect(graphNode(view, "Work/A").style.width).toBe("188px");
      expect(graphNode(view, "Work/B").style.width).toBe("144px");
      matchMedia.mockReturnValue({ matches: false } as MediaQueryList);
      view.onResize();
      expect(graphNode(view, "Work/A").style.width).toBe("178px");
      expect(graphNode(view, "Work/B").style.width).toBe("144px");
      settings.layoutDirection = "top-to-bottom";
      await view.onOpen();
      expect(graphNode(view, "Work/A").style.width).toBe("144px");
      expect(graphNode(view, "Work/B").style.width).toBe("144px");
    } finally {
      matchMedia.mockRestore();
    }
  });

  it.each([
    { direction: "left-to-right", coarse: false, height: 46 },
    { direction: "left-to-right", coarse: true, height: 46 },
    { direction: "top-to-bottom", coarse: false, height: 46 },
    { direction: "top-to-bottom", coarse: true, height: 72 },
  ] as const)("shares $height px card height between DOM 2D and 3D ($direction, coarse: $coarse)", async ({ direction, coarse, height }) => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({ matches: coarse } as MediaQueryList);
    const style = document.head.createEl("style");
    style.textContent = readFileSync("src/ui/node-graph.css", "utf8");
    try {
      const { view } = await graphViewFixture(true, { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), layoutDirection: direction });
      document.body.append(view.contentEl);
      expect(graphNode(view, "Work").style.height).toBe(`${height}px`);
      expect(graphNode(view, "Personal").style.height).toBe(`${height}px`);
      [...view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")]
        .find((button) => button.textContent === "3D")!.click();
      for (const path of ["Work", "Personal"]) {
        expect(window.getComputedStyle(graphNode(view, path)).height).toBe(`${height}px`);
      }
      const internal = view as unknown as {
        displayGraphData: { layout: { nodeHeight: number } };
        projected3D: Map<string, { x: number; y: number; scale: number }>;
        projectedNodeBox: (point: { x: number; y: number; scale: number }) => { height: number };
      };
      expect(internal.displayGraphData.layout.nodeHeight).toBe(height);
      const point = internal.projected3D.get("Work")!;
      expect(internal.projectedNodeBox(point).height).toBeCloseTo(height * Math.max(0.65, Math.min(1.2, point.scale)));
    } finally {
      style.remove();
      matchMedia.mockRestore();
    }
  });

  it.each([
    { childCount: 60, coarse: false, expansionWidth: 40, iconWidth: 30 },
    { childCount: 60, coarse: true, expansionWidth: 44, iconWidth: 44 },
    { childCount: 100, coarse: true, expansionWidth: 47, iconWidth: 44 },
  ])("keeps the vertical expansion button wide enough for $childCount children (coarse: $coarse)", async ({ childCount, coarse, expansionWidth, iconWidth }) => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({ matches: coarse } as MediaQueryList);
    const touchPoints = vi.spyOn(window.navigator, "maxTouchPoints", "get").mockReturnValue(coarse ? 1 : 0);
    const style = document.head.createEl("style");
    style.textContent = readFileSync("src/ui/node-graph.css", "utf8");
    const snapshot = nodeGraphSnapshot();
    for (const path of [...snapshot.records.keys()]) {
      if (path.startsWith("Work/")) snapshot.records.delete(path);
    }
    for (let index = 0; index < childCount; index++) {
      const path = `Work/Child ${index}`;
      snapshot.records.set(path, record(path, `Child ${index}`, "Work", `${path}/Child ${index}.md`));
    }
    const dependencies = graphViewDependencies(snapshot, {
      ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), layoutDirection: "top-to-bottom",
    });
    const view = new FolderNodeGraphView({ app: dependencies.app } as never, dependencies.service, dependencies.options);
    openViews.push(view);
    document.body.append(view.contentEl);
    try {
      await view.onOpen();
      const assertHandles = (): void => {
        const expand = expandHandle(view, "Work");
        const icon = graphNode(view, "Work").querySelector<HTMLElement>(".folder-nodes-node-graph-node-icon-handle")!;
        expect(expand.querySelector(".folder-nodes-node-graph-node-child-count")?.textContent).toBe(String(childCount));
        expect(window.getComputedStyle(expand).width).toBe(`${expansionWidth}px`);
        expect(window.getComputedStyle(icon).width).toBe(`${iconWidth}px`);
        if (coarse) {
          expect(window.getComputedStyle(expand).minWidth).toBe("44px");
          expect(window.getComputedStyle(expand).height).toBe("44px");
        }
      };
      assertHandles();
      expect(expandHandle(view, "Work").getAttribute("aria-expanded")).toBe("false");
      expandHandle(view, "Work").click();
      assertHandles();
      expect(expandHandle(view, "Work").getAttribute("aria-expanded")).toBe("true");
      expect(visiblePaths(view).filter((path) => path.startsWith("Work/"))).toHaveLength(childCount);
    } finally {
      view.contentEl.remove();
      style.remove();
      touchPoints.mockRestore();
      matchMedia.mockRestore();
    }
  });

  it("keeps coarse vertical dense DOM dots small and expands selected cards to the shared height", async () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const style = document.head.createEl("style");
    style.textContent = readFileSync("src/ui/node-graph.css", "utf8");
    const snapshot = nodeGraphSnapshot();
    for (let index = 0; index < 30; index++) {
      const path = `N${index}`;
      snapshot.records.set(path, record(path, path, "", `${path}/${path}.md`));
    }
    const dependencies = graphViewDependencies(snapshot, {
      ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), defaultDimension: "3d", layoutDirection: "top-to-bottom",
    });
    const view = new FolderNodeGraphView({ app: dependencies.app } as never, dependencies.service, dependencies.options);
    openViews.push(view);
    document.body.append(view.contentEl);
    try {
      await view.onOpen();
      expect(view.contentEl.classList.contains("is-dense-3d")).toBe(true);
      expect(window.getComputedStyle(graphNode(view, "N0")).height).toBe("16px");
      nodeBody(view, "N0").click();
      expect(window.getComputedStyle(graphNode(view, "N0")).height).toBe("72px");
      expect(window.getComputedStyle(graphNode(view, "N1")).height).toBe("16px");
    } finally {
      view.contentEl.remove();
      style.remove();
      matchMedia.mockRestore();
    }
  });

  it("passes the shared coarse vertical height through the DOM-to-Canvas boundary", async () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const snapshot = nodeGraphSnapshot();
    for (let index = 0; index < 60; index++) {
      const path = `N${index}`;
      snapshot.records.set(path, record(path, path, "", `${path}/${path}.md`));
    }
    const dependencies = graphViewDependencies(snapshot, {
      ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: 50, layoutDirection: "top-to-bottom",
    });
    const view = new FolderNodeGraphView({ app: dependencies.app } as never, dependencies.service, dependencies.options);
    openViews.push(view);
    try {
      await view.onOpen();
      const internal = view as unknown as { canvasRenderer: { data: { layout: { nodeHeight: number } } } };
      expect(internal.canvasRenderer.data.layout.nodeHeight).toBe(72);
      [...view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")]
        .find((button) => button.textContent === "3D")!.click();
      expect(internal.canvasRenderer.data.layout.nodeHeight).toBe(72);
    } finally {
      matchMedia.mockRestore();
    }
  });

  it("keeps siblings as context and clears focus from the background or Escape", async () => {
    const fixture = await graphViewFixture();
    expandHandle(fixture.view, "Work").click();
    expandHandle(fixture.view, "Personal").click();
    nodeBody(fixture.view, "Work").click();

    expect(graphNode(fixture.view, "Work").classList.contains("is-focused")).toBe(true);
    for (const path of ["", "Work/A", "Work/B", "Personal"]) {
      expect(graphNode(fixture.view, path).classList.contains("is-muted"), path).toBe(false);
    }
    expect(graphNode(fixture.view, "Personal/Home").classList.contains("is-muted")).toBe(true);
    expect(scopeButton(fixture.view, "local").disabled).toBe(false);

    const surface = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
    surface?.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, button: 0, clientX: 10, clientY: 10, pointerId: 1, pointerType: "mouse",
    }));
    surface?.dispatchEvent(new PointerEvent("pointerup", {
      bubbles: true, button: 0, clientX: 10, clientY: 10, pointerId: 1, pointerType: "mouse",
    }));
    expect(fixture.view.contentEl.querySelector(".folder-nodes-node-graph-node.is-focused")).toBeNull();
    expect(fixture.view.contentEl.querySelector(".folder-nodes-node-graph-node.is-muted")).toBeNull();
    expect(scopeButton(fixture.view, "local").disabled).toBe(true);

    nodeBody(fixture.view, "Work").click();
    const escape = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape" });
    nodeBody(fixture.view, "Work").dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(fixture.view.contentEl.querySelector(".folder-nodes-node-graph-node.is-focused")).toBeNull();
  });

  it("keeps multiple branches open and applies Alt to the whole selected branch", async () => {
    const fixture = await graphViewFixture();
    expandHandle(fixture.view, "Work").click();
    expectVisible(fixture.view, ["", "Work", "Personal", "Work/A", "Work/B"]);
    expandHandle(fixture.view, "Personal").click();
    expectVisible(fixture.view, ["", "Work", "Personal", "Work/A", "Work/B", "Personal/Home"]);

    expandHandle(fixture.view, "Work/A").dispatchEvent(new MouseEvent("click", {
      altKey: true, bubbles: true,
    }));
    expectVisible(fixture.view, [
      "", "Work", "Personal", "Work/A", "Work/B", "Personal/Home",
      "Work/A/One", "Work/A/Two", "Work/A/One/Deep",
    ]);
    nodeBody(fixture.view, "Work/A/One/Deep").click();

    expandHandle(fixture.view, "Work/A").dispatchEvent(new MouseEvent("click", {
      altKey: true, bubbles: true,
    }));
    expectVisible(fixture.view, ["", "Work", "Personal", "Work/A", "Work/B", "Personal/Home"]);
    expect(graphNode(fixture.view, "Work/A").classList.contains("is-focused")).toBe(true);
    expect(expandHandle(fixture.view, "Work").getAttribute("aria-expanded")).toBe("true");
    expect(expandHandle(fixture.view, "Personal").getAttribute("aria-expanded")).toBe("true");
  });

  it("requests workspace persistence only for serialized graph state", async () => {
    const fixture = await graphViewFixture();
    fixture.requestSaveLayout.mockClear();
    expandHandle(fixture.view, "Work").click();
    expect(fixture.requestSaveLayout).toHaveBeenCalledTimes(1);

    nodeBody(fixture.view, "Work").click();
    expect(fixture.requestSaveLayout).toHaveBeenCalledTimes(1);
    fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")?.click();
    expect(fixture.requestSaveLayout).toHaveBeenCalledTimes(2);
    scopeButton(fixture.view, "subtree").click();
    expect(fixture.requestSaveLayout).toHaveBeenCalledTimes(3);
    const threeD = [...fixture.view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")]
      .find((button) => button.textContent === "3D");
    threeD?.click();
    expect(fixture.requestSaveLayout).toHaveBeenCalledTimes(4);
  });

  it("keeps expansion per scope for the leaf but never serializes or restores it across leaves", async () => {
    const fixture = await graphViewFixture();
    expandHandle(fixture.view, "Work").click();
    nodeBody(fixture.view, "Work").click();
    scopeButton(fixture.view, "subtree").click();
    expectVisible(fixture.view, ["Work", "Work/A", "Work/B"]);
    expandHandle(fixture.view, "Work/A").click();
    expectVisible(fixture.view, ["Work", "Work/A", "Work/B", "Work/A/One", "Work/A/Two"]);

    fixture.view.setGraphScope({ mode: "global" });
    expectVisible(fixture.view, ["", "Work", "Personal", "Work/A", "Work/B"]);
    fixture.view.setGraphScope({ mode: "subtree", rootPath: "Work" });
    expectVisible(fixture.view, ["Work", "Work/A", "Work/B", "Work/A/One", "Work/A/Two"]);
    expect(fixture.view.getState()).not.toHaveProperty("expansion");

    const restarted = await graphViewFixture();
    await restarted.view.setState(fixture.view.getState(), {} as never);
    await restarted.view.onOpen();
    expectVisible(restarted.view, ["Work", "Work/A", "Work/B"]);
  });

  it("overlays direct links only when enabled and migrates legacy workspace relation state", async () => {
    const fixture = await graphViewFixture();
    expandHandle(fixture.view, "Work").click();
    nodeBody(fixture.view, "Work/A").click();
    scopeButton(fixture.view, "local").click();
    const toggle = fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle");
    expect(toggle?.getAttribute("aria-checked")).toBe("false");
    expect(fixture.view.getState().showLinks).toBe(false);
    toggle?.click();

    expect(fixture.view.getState().showLinks).toBe(true);
    expect(fixture.view.contentEl.querySelector("[data-node-path='Personal/Home']")?.classList.contains("is-boundary")).toBe(true);
    expect(fixture.view.contentEl.querySelector("[data-node-path='Work/B']")?.classList.contains("is-boundary")).toBe(true);
    expect(fixture.view.contentEl.querySelectorAll("path.is-link")).toHaveLength(3);
    expect(fixture.view.contentEl.querySelectorAll("path.is-structure")).toHaveLength(3);
    expect(fixture.view.contentEl.querySelector(".folder-nodes-node-graph-link-summary")?.textContent).toBe("Visible links: 3");

    fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")?.click();
    expect(fixture.view.contentEl.querySelector("[data-node-path='Personal/Home']")).toBeNull();
    expect(fixture.view.contentEl.querySelector("[data-node-path='Work/B']")).toBeNull();
    expect(fixture.view.contentEl.querySelectorAll("path.is-link")).toHaveLength(0);

    const migrated = await graphViewFixture(false);
    await migrated.view.setState({ relationMode: "hybrid" }, {} as never);
    await migrated.view.onOpen();
    expect(migrated.view.getState().showLinks).toBe(true);
    expect(migrated.view.contentEl.querySelector(".folder-nodes-node-graph-links-toggle")?.getAttribute("aria-checked")).toBe("true");

    const noLinks = await graphViewFixture(false);
    noLinks.snapshot.links.clear();
    await noLinks.view.onOpen();
    noLinks.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")?.click();
    const emptySummary = noLinks.view.contentEl.querySelector(".folder-nodes-node-graph-link-summary");
    expect(emptySummary?.classList.contains("is-empty")).toBe(true);
    expect(emptySummary?.textContent).toBe("No visible links in the current scope");
  });

  it.each(["toggle", "unlink"] as const)("reconciles selection when a local link-only card disappears on %s", async (change) => {
    const { view, snapshot } = await graphViewFixture();
    view.setGraphScope({ mode: "local", rootPath: "Work/A" });
    const toggle = view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")!;
    toggle.click();
    nodeBody(view, "Personal/Home").click();
    expect(view.getState().focus).toBe("Personal/Home");
    if (change === "toggle") toggle.click();
    else {
      snapshot.links.clear();
      (snapshot as { revision: number }).revision += 1;
      view.refresh();
    }
    await vi.waitFor(() => expect(view.contentEl.querySelector("[data-node-path='Personal/Home']")).toBeNull());
    expect(view.getState().focus).toBeNull();
    expect(scopeButton(view, "subtree").disabled).toBe(true);

    view.setFocus("removed");
    expect(view.getState().focus).toBeNull();
  });

  it("temporarily reveals a hidden search result and restores focus and expansion on Escape", async () => {
    const fixture = await graphViewFixture();
    expandHandle(fixture.view, "Personal").click();
    nodeBody(fixture.view, "Personal").click();
    fixture.requestSaveLayout.mockClear();
    expect(graphNode(fixture.view, "Personal/Home")).not.toBeNull();
    expect(fixture.view.contentEl.querySelector("[data-node-path='Work/A/One/Deep']")).toBeNull();
    const surfaceBeforeSearch = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
    const stageBeforeSearch = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-stage");
    const canvasBeforeSearch = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
    if (surfaceBeforeSearch !== null) {
      surfaceBeforeSearch.scrollLeft = 37;
      surfaceBeforeSearch.scrollTop = 29;
    }
    if (stageBeforeSearch !== null && canvasBeforeSearch !== null) {
      stageBeforeSearch.style.width = "777px";
      stageBeforeSearch.style.height = "555px";
      canvasBeforeSearch.style.left = "11px";
      canvasBeforeSearch.style.top = "13px";
      canvasBeforeSearch.style.transform = "scale(0.73)";
    }

    let search = searchInput(fixture.view);
    expect(search.closest(".folder-nodes-node-graph-search")).not.toBeNull();
    search.value = "Deep";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(fixture.view.contentEl.querySelector("[data-node-path='Work/A/One/Deep']")?.classList.contains("is-search-match")).toBe(true);
    expect(fixture.requestSaveLayout).not.toHaveBeenCalled();
    search = searchInput(fixture.view);
    search.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
    expect(graphNode(fixture.view, "Work/A/One/Deep").classList.contains("is-focused")).toBe(true);
    expect(fixture.requestSaveLayout).toHaveBeenCalledTimes(1);

    search = searchInput(fixture.view);
    search.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
    expect(fixture.view.contentEl.querySelector("[data-node-path='Work/A/One/Deep']")).toBeNull();
    expect(graphNode(fixture.view, "Personal/Home")).not.toBeNull();
    expect(graphNode(fixture.view, "Personal").classList.contains("is-focused")).toBe(true);
    expect(searchInput(fixture.view).value).toBe("");
    const restoredSurface = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
    const restoredStage = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-stage");
    const restoredCanvas = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
    expect(restoredSurface?.scrollLeft).toBe(37);
    expect(restoredSurface?.scrollTop).toBe(29);
    expect(restoredStage?.style.width).toBe("777px");
    expect(restoredStage?.style.height).toBe("555px");
    expect(restoredCanvas?.style.left).toBe("11px");
    expect(restoredCanvas?.style.top).toBe("13px");
    expect(restoredCanvas?.style.transform).toBe("scale(0.73)");
    expect(fixture.requestSaveLayout).toHaveBeenCalledTimes(2);
  });

  it.each(["DOM", "Canvas"])("steps through ranked search matches in %s and restores the pre-search selection", async (renderer) => {
    const { view, requestSaveLayout } = await graphViewFixture(true, {
      ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS),
      largeGraphThreshold: renderer === "Canvas" ? 1 : 500,
    });
    document.body.append(view.containerEl);
    try {
      view.setFocus("Personal");
      requestSaveLayout.mockClear();
      const input = searchInput(view);
      const status = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-search-status")!;
      const previous = view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-search-step='-1']")!;
      const next = view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-search-step='1']")!;
      input.value = "Work";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      expect(status.textContent).toBe("1 of 6");
      expect(previous.disabled).toBe(false);
      const composingEnter = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", shiftKey: true });
      Object.defineProperty(composingEnter, "keyCode", { value: 229 });
      input.dispatchEvent(composingEnter);
      expect(status.textContent).toBe("1 of 6");
      expect(composingEnter.defaultPrevented).toBe(false);
      previous.focus();
      previous.click();
      expect(status.textContent).toBe("6 of 6");
      expect(document.activeElement).toBe(previous);
      if (renderer === "DOM") expect(graphNode(view, "Work/A/Two").classList.contains("is-search-preview")).toBe(true);
      next.click();
      expect(status.textContent).toBe("1 of 6");
      next.click();
      expect(status.textContent).toBe("2 of 6");
      input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", shiftKey: true }));
      expect(status.textContent).toBe("1 of 6");
      next.click();
      expect(view.getState().focus).toBe("Personal");
      expect(requestSaveLayout).not.toHaveBeenCalled();
      input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
      expect(view.getState().focus).toBe("Work/A");
      next.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
      expect(status.textContent).toBe("");
      expect(input.value).toBe("");
      expect(document.activeElement).toBe(input);
      expect(view.getState().focus).toBe("Personal");
      if (renderer === "DOM") expect(visiblePaths(view)).not.toContain("Work/A");

      input.value = "missing node";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      expect(status.textContent).toBe("No matches");
      expect(previous.disabled && next.disabled).toBe(true);
      input.value = "Deep";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      expect(status.textContent).toBe("1 of 1");
      expect(previous.disabled && next.disabled).toBe(true);
    } finally { view.containerEl.remove(); }
  });

  it.each([["DOM", 500, "-1"], ["Canvas", 1, "1"]] as const)(
    "returns focus to search when the %s graph refresh removes the last matches",
    async (_renderer, largeGraphThreshold, step) => {
      const { view, snapshot } = await graphViewFixture(true, {
        ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold,
      });
      document.body.append(view.containerEl);
      try {
        const input = searchInput(view);
        const button = view.contentEl.querySelector<HTMLButtonElement>(`[data-node-graph-search-step='${step}']`)!;
        input.value = "Work";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        button.focus();
        expect(document.activeElement).toBe(button);
        for (const path of snapshot.records.keys()) {
          if (path === "Work" || path.startsWith("Work/")) snapshot.records.delete(path);
        }
        view.refresh();
        await vi.waitFor(() => expect(button.disabled).toBe(true));
        expect(document.activeElement).toBe(input);
      } finally { view.containerEl.remove(); }
    },
  );

  it("restores the real Canvas camera after temporary search reveal", async () => {
    const settings = { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: 1 };
    const fixture = await graphViewFixture(true, settings);
    fixture.view.setFocus("Work");
    const camera = {
      camera2D: { panX: 83, panY: -41, zoom: 1.35 },
      camera3D: { panX: 17, panY: 29, pitch: 0.1, yaw: -0.2, zoom: 0.8 },
      dimension: "2d" as const,
    };
    const renderer = (fixture.view as unknown as {
      canvasRenderer: { restoreViewportState: (state: typeof camera) => void } | null;
    }).canvasRenderer;
    renderer?.restoreViewportState(camera);

    let search = searchInput(fixture.view);
    search.value = "Deep";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect((fixture.view as unknown as {
      canvasRenderer: { readonly focusPath: string | null } | null;
    }).canvasRenderer?.focusPath).toBe("Work");
    search = searchInput(fixture.view);
    search.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
    expect((fixture.view as unknown as {
      canvasRenderer: { readonly focusPath: string | null } | null;
    }).canvasRenderer?.focusPath).toBe("Work/A/One/Deep");
    search = searchInput(fixture.view);
    search.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));

    const restored = (fixture.view as unknown as {
      canvasRenderer: { captureViewportState: () => typeof camera } | null;
    }).canvasRenderer?.captureViewportState();
    expect(restored).toEqual(camera);
    expect((fixture.view as unknown as {
      canvasRenderer: { readonly focusPath: string | null } | null;
    }).canvasRenderer?.focusPath).toBe("Work");
  });

  it("reveals an externally focused hidden path without changing the active scope", async () => {
    const fixture = await graphViewFixture();
    fixture.view.setFocus("Work/A/One/Deep");
    expect(graphNode(fixture.view, "Work/A/One/Deep").classList.contains("is-focused")).toBe(true);
    expect(fixture.view.getState().scope).toEqual({ mode: "global" });
  });

  it("reveals a newly indexed target before the graph's scheduled refresh", async () => {
    const { view, snapshot } = await graphViewFixture();
    const parent = snapshot.records.get("Work/A/One")!;
    const path = "Work/A/One/New";
    snapshot.records.set(path, { ...parent, path, label: "New", parentPath: parent.path, notePath: path + "/New.md" });
    (snapshot as { revision: number }).revision += 1;
    view.setFocus(path);
    expect(nodeBody(view, path)).toBeDefined();
    expect(view.getState().focus).toBe(path);
  });

  it("remaps persisted leaf paths on folder rename and prunes them on delete", async () => {
    const fixture = await graphViewFixture();
    fixture.view.setGraphScope({ mode: "local", rootPath: "Work/A" });
    fixture.view.setFocus("Work/A/One");

    fixture.view.remapPathState("Work", "Projects");
    expect(fixture.view.getState()).toMatchObject({
      focus: "Projects/A/One",
      scope: { mode: "local", rootPath: "Projects/A" },
    });

    fixture.view.removePathState("Projects");
    expect(fixture.view.getState()).toMatchObject({ focus: null, scope: { mode: "global" } });
  });

  it("falls back from stale persisted scope and focus during cold start", async () => {
    const fixture = await graphViewFixture(false);
    await fixture.view.setState({
      focus: "Removed/Child",
      scope: { mode: "subtree", rootPath: "Removed" },
    }, {} as never);
    await fixture.view.onOpen();
    expect(fixture.view.getState()).toMatchObject({ focus: null, scope: { mode: "global" } });
    expectVisible(fixture.view, ["", "Work", "Personal"]);
  });

  it("reveals a valid persisted deep focus without serializing transient expansion", async () => {
    const fixture = await graphViewFixture(false);
    await fixture.view.setState({ focus: "Work/A/One/Deep", scope: { mode: "global" } }, {} as never);
    await fixture.view.onOpen();
    expect(graphNode(fixture.view, "Work/A/One/Deep").classList.contains("is-focused")).toBe(true);
    expect(fixture.view.getState()).not.toHaveProperty("expansion");
  });

  it("offers exact range counts and keeps local expansion inside the selected subtree", async () => {
    const fixture = await graphViewFixture();
    fixture.view.setFocus("Work/A");
    fixture.view.setGraphScope({ mode: "local", rootPath: "Work/A" });
    expectVisible(fixture.view, ["Work", "Work/A", "Work/A/One", "Work/A/Two"]);
    expect(graphNode(fixture.view, "Work").querySelector(".folder-nodes-node-graph-node-expand-handle")).toBeNull();
    expect(fixture.view.contentEl.querySelector("[data-node-path='Work/B']")).toBeNull();

    fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-range-button")?.click();
    const menu = lastMenu();
    expect(menu.items.map(({ title }) => title)).toEqual([
      "Expand next level",
      "Expand 2 levels",
      "Expand 3 levels",
      "Expand the entire local scope (nodes: 5)",
      "Collapse to level 1",
    ]);
    menu.items[3]?.click?.();
    expectVisible(fixture.view, ["Work", "Work/A", "Work/A/One", "Work/A/Two", "Work/A/One/Deep"]);
    nodeBody(fixture.view, "Work/A/One/Deep").click();
    expect(fixture.view.contentEl.querySelector("[data-node-path='Work/B']")).toBeNull();

    fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-range-button")?.click();
    lastMenu().items[4]?.click?.();
    expectVisible(fixture.view, ["Work", "Work/A", "Work/A/One", "Work/A/Two"]);
    expect(graphNode(fixture.view, "Work/A/One").classList.contains("is-focused")).toBe(true);
  });

  it("does not leak temporary search expansion into a scope session", async () => {
    const fixture = await graphViewFixture();
    let search = searchInput(fixture.view);
    search.value = "Deep";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(graphNode(fixture.view, "Work/A/One/Deep")).not.toBeNull();

    fixture.view.setGraphScope({ mode: "subtree", rootPath: "Personal" });
    fixture.view.setGraphScope({ mode: "global" });
    expect(fixture.view.contentEl.querySelector("[data-node-path='Work/A/One/Deep']")).toBeNull();
    expectVisible(fixture.view, ["", "Work", "Personal"]);
  });

  it("uses native 2D wheel browsing and pointer-anchored Ctrl/Cmd wheel zoom with shared controls", async () => {
    const fixture = await graphViewFixture();
    const surface = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
    const canvas = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
    if (surface === null || canvas === null) throw new Error("Missing DOM graph viewport");
    Object.defineProperties(surface, {
      clientHeight: { configurable: true, value: 600 },
      clientWidth: { configurable: true, value: 800 },
    });
    surface.getBoundingClientRect = () => ({
      bottom: 600, height: 600, left: 0, right: 800, top: 0, width: 800, x: 0, y: 0,
      toJSON: () => ({}),
    });

    const plainWheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 120 });
    surface.dispatchEvent(plainWheel);
    expect(plainWheel.defaultPrevented).toBe(false);
    expect(canvas.style.transform).toBe("");

    surface.scrollLeft = 40;
    surface.scrollTop = 50;
    surface.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, button: 0, clientX: 200, clientY: 200, pointerId: 1, pointerType: "mouse",
    }));
    surface.dispatchEvent(new PointerEvent("pointermove", {
      bubbles: true, clientX: 150, clientY: 140, pointerId: 1, pointerType: "mouse",
    }));
    surface.dispatchEvent(new PointerEvent("pointerup", {
      bubbles: true, clientX: 150, clientY: 140, pointerId: 1, pointerType: "mouse",
    }));
    expect(Number.parseFloat(canvas.style.left) - surface.scrollLeft).toBe(-90);
    expect(Number.parseFloat(canvas.style.top) - surface.scrollTop).toBe(-110);

    const zoomWheel = new WheelEvent("wheel", {
      bubbles: true, cancelable: true, clientX: 400, clientY: 300, deltaY: -120,
    });
    Object.defineProperty(zoomWheel, "ctrlKey", { configurable: true, value: true });
    surface.dispatchEvent(zoomWheel);
    expect(zoomWheel.defaultPrevented).toBe(true);
    expect(new DOMMatrix(canvas.style.transform).a).toBeGreaterThan(1);
    const zoomLevel = fixture.view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-reset']");
    expect(zoomLevel?.textContent).not.toBe("100%");

    zoomLevel?.click();
    expect(new DOMMatrix(canvas.style.transform).a).toBeCloseTo(1);
    expect(zoomLevel?.textContent).toBe("100%");

    fixture.view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-in']")?.click();
    expect(new DOMMatrix(canvas.style.transform).a).toBeCloseTo(1.2);
    nodeBody(fixture.view, "Work").dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "-" }));
    expect(new DOMMatrix(canvas.style.transform).a).toBeCloseTo(1);

    expect(fixture.view.contentEl.querySelector(".folder-nodes-node-graph-viewport-controls")).not.toBeNull();
  });

  it("shares viewport buttons and keyboard zoom with Canvas graphs", async () => {
    const settings = { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: 1 };
    const fixture = await graphViewFixture(true, settings);
    const renderer = (fixture.view as unknown as {
      canvasRenderer: { currentZoom: () => number } | null;
    }).canvasRenderer;
    if (renderer === null) throw new Error("Missing Canvas graph renderer");
    const zoomLevel = fixture.view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-reset']");
    const zoomIn = fixture.view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-in']");
    const canvas = fixture.view.contentEl.querySelector<HTMLCanvasElement>(".folder-nodes-node-graph-render-canvas");
    if (zoomLevel === null || zoomIn === null || canvas === null) throw new Error("Missing Canvas viewport controls");

    const before = renderer.currentZoom();
    zoomIn.click();
    expect(renderer.currentZoom()).toBeGreaterThan(before);
    expect(zoomLevel.textContent).not.toBe(`${Math.round(before * 100)}%`);

    zoomLevel.click();
    expect(renderer.currentZoom()).toBeCloseTo(1);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "-" }));
    expect(renderer.currentZoom()).toBeLessThan(1);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "0" }));
    expect(Number.parseInt(zoomLevel.textContent ?? "0", 10)).toBeGreaterThan(0);
  });

  it("keeps the default DOM threshold boundary readable instead of shrinking cards to dots", async () => {
    const records = new Map<string, NodeGraphIndexRecord>();
    records.set("", record("", "Threshold Vault", null, "Threshold Vault.md"));
    for (let index = 0; index < 499; index += 1) {
      const path = `N${String(index).padStart(3, "0")}`;
      records.set(path, record(path, path, "", `${path}/${path}.md`));
    }
    const snapshot: MutableNodeGraphIndexSnapshot = { links: new Map(), records, revision: 1 };
    const dependencies = graphViewDependencies(snapshot);
    const view = new FolderNodeGraphView({ app: dependencies.app } as never, dependencies.service, dependencies.options);
    openViews.push(view);
    await view.onOpen();
    expect(view.contentEl.querySelector("canvas")).toBeNull();

    const surface = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
    Object.defineProperties(surface, {
      clientHeight: { configurable: true, value: 600 },
      clientWidth: { configurable: true, value: 1_000 },
      scrollTo: { configurable: true, value: vi.fn() },
    });
    view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='fit']")?.click();

    const canvas = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
    const stage = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-stage");
    expect(canvas?.style.transform).toBe("scale(0.65)");
    expect(Number.parseFloat(stage?.style.height ?? "0")).toBeGreaterThan(600);
  });

  it("does not expose a no-op local parent toggle when the scene uses Canvas", async () => {
    const settings = { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: 1 };
    const fixture = await graphViewFixture(true, settings);
    fixture.view.setFocus("Work/A");
    fixture.view.setGraphScope({ mode: "local", rootPath: "Work/A" });
    const renderer = (fixture.view as unknown as {
      canvasRenderer: { data: { records: ReadonlyMap<string, { readonly childCount?: number }> } } | null;
    }).canvasRenderer;
    expect(renderer).not.toBeNull();
    expect(renderer?.data.records.get("Work")?.childCount).toBe(0);
  });

  it("keeps 2D fit, top-to-bottom layout, 3D projection, and disabled short-circuit behavior", async () => {
    const settings = structuredClone(DEFAULT_NODE_GRAPH_SETTINGS);
    const fixture = await graphViewFixture(true, settings);
    const surface = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
    Object.defineProperties(surface, {
      clientHeight: { configurable: true, value: 100 },
      clientWidth: { configurable: true, value: 100 },
      scrollTo: { configurable: true, value: vi.fn() },
    });
    fixture.view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='fit']")?.click();
    expect(surface?.scrollTo).toHaveBeenCalledWith({
      behavior: "smooth",
      left: expect.any(Number),
      top: expect.any(Number),
    });

    settings.layoutDirection = "top-to-bottom";
    fixture.view.refresh();
    await new Promise((resolve) => window.setTimeout(resolve, 60));
    const root = graphNode(fixture.view, "");
    const work = graphNode(fixture.view, "Work");
    expect(Number.parseFloat(root.style.top)).toBeLessThan(Number.parseFloat(work.style.top));
    const twoDData = (fixture.view as unknown as {
      displayGraphData: { layout: { nodes: readonly unknown[] }; points3D: readonly unknown[] } | null;
    }).displayGraphData;
    expect(twoDData?.layout.nodes.length).toBeGreaterThan(0);
    expect(twoDData?.points3D).toHaveLength(0);

    const threeD = [...fixture.view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")]
      .find((button) => button.textContent === "3D");
    fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")?.click();
    expect(fixture.view.contentEl.classList.contains("is-3d")).toBe(false);
    threeD?.click();
    expect(fixture.view.contentEl.classList.contains("is-3d")).toBe(true);
    expect(graphNode(fixture.view, "Work").style.transform).toContain("translate(-50%, -50%) scale(");
    const threeDData = (fixture.view as unknown as {
      displayGraphData: { layout: { nodes: readonly unknown[] }; points3D: readonly unknown[] } | null;
    }).displayGraphData;
    expect(threeDData?.layout.nodes).toHaveLength(0);
    expect(threeDData?.points3D.length).toBeGreaterThan(0);

    const disabledSettings = { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), enabled: false };
    const disabled = await graphViewFixture(false, disabledSettings);
    await disabled.view.onOpen();
    expect(disabled.getIndexSnapshot).not.toHaveBeenCalled();
    expect(disabled.view.contentEl.querySelector(".folder-nodes-node-graph-disabled")?.getAttribute("role")).toBe("status");
    expect(disabled.view.contentEl.querySelector(".folder-nodes-node-graph-toolbar")).toBeNull();
  });

  it("preserves an active search input through expansion and clearing during composition", async () => {
    const { view } = await graphViewFixture();
    document.body.append(view.contentEl);
    try {
      const search = searchInput(view);
      search.focus();
      search.dispatchEvent(new Event("compositionstart", { bubbles: true }));
      search.value = "Deep";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      expect(visiblePaths(view)).toContain("Work/A/One/Deep");
      expect(searchInput(view)).toBe(search);
      expect(document.activeElement).toBe(search);

      const composingEnter = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" });
      Object.defineProperty(composingEnter, "isComposing", { value: true });
      search.dispatchEvent(composingEnter);
      expect(view.getState().focus).toBeNull();
      search.dispatchEvent(new Event("compositionend", { bubbles: true }));
      search.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
      expect(searchInput(view)).toBe(search);
      expect(document.activeElement).toBe(search);
      expect(search.value).toBe("");
      expect(visiblePaths(view)).not.toContain("Work/A/One/Deep");
    } finally {
      view.contentEl.remove();
    }
  });

  it("retains DOM 2D pan, scroll, and zoom on link toggles and incremental refresh", async () => {
    const { view } = await graphViewFixture();
    const setViewport = () => {
      const surface = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll")!;
      const canvas = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas")!;
      surface.scrollLeft = 29;
      surface.scrollTop = 43;
      canvas.style.left = "18px";
      canvas.style.top = "26px";
      canvas.style.transform = "scale(0.73)";
    };
    const readViewport = () => {
      const surface = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll")!;
      const canvas = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas")!;
      return { x: surface.scrollLeft, y: surface.scrollTop, left: canvas.style.left, top: canvas.style.top, transform: canvas.style.transform };
    };
    setViewport();
    const expected = readViewport();
    view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")!.click();
    expect(readViewport()).toEqual(expected);
    const previousCanvas = view.contentEl.querySelector(".folder-nodes-node-graph-canvas");
    view.refresh();
    await vi.waitFor(() => expect(view.contentEl.querySelector(".folder-nodes-node-graph-canvas")).not.toBe(previousCanvas));
    expect(readViewport()).toEqual(expected);
    view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-reset']")!.click();
    expect(new DOMMatrix(readViewport().transform).a).toBeCloseTo(1);
    view.setGraphScope({ mode: "subtree", rootPath: "Work" });
    expect(readViewport()).not.toEqual(expected);
  });

  it.each(["2d", "3d"] as const)("retains the Canvas %s camera on same-scope link toggles and refresh", async (dimension) => {
    const settings = { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), defaultDimension: dimension, largeGraphThreshold: 1 };
    const { view } = await graphViewFixture(true, settings);
    const camera = {
      camera2D: { panX: 81, panY: -47, zoom: 1.35 },
      camera3D: { panX: 17, panY: 29, pitch: 0.1, yaw: -0.2, zoom: 1.42 },
      dimension,
    };
    const active = () => (view as unknown as {
      canvasRenderer: { captureViewportState: () => typeof camera; restoreViewportState: (state: typeof camera) => void } | null;
    }).canvasRenderer;
    const originalRenderer = active();
    if (originalRenderer === null) throw new Error("Expected Canvas graph");
    originalRenderer.restoreViewportState(camera);
    view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")!.click();
    expect(active()?.captureViewportState()).toEqual(camera);
    const afterToggle = active();
    view.refresh();
    await vi.waitFor(() => expect(active()).not.toBe(afterToggle));
    expect(active()?.captureViewportState()).toEqual(camera);
    view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='fit']")!.click();
    expect(active()?.captureViewportState()).not.toEqual(camera);
  });

  it("preserves DOM 3D camera on non-dimensional redraws", async () => {
    const settings = { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), defaultDimension: "3d" as const };
    const { view } = await graphViewFixture(true, settings);
    const internal = view as unknown as { camera: NodeGraphCamera };
    internal.camera = { ...defaultNodeGraphCamera(), panX: 83, panY: -12, zoom: 1.45 };
    const prior = { ...internal.camera };
    view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")!.click();
    expect(internal.camera).toEqual(prior);
    const beforeRefresh = view.contentEl.querySelector(".folder-nodes-node-graph-canvas-3d");
    view.refresh();
    await vi.waitFor(() => expect(view.contentEl.querySelector(".folder-nodes-node-graph-canvas-3d")).not.toBe(beforeRefresh));
    expect(internal.camera).toEqual(prior);
  });

  it.each([
    ["DOM 2D", "2d", 500], ["DOM 3D", "3d", 500],
    ["Canvas 2D", "2d", 1], ["Canvas 3D", "3d", 1],
  ] as const)("binds one viewport action after retained-toolbar redraws in %s", async (_renderer, dimension, threshold) => {
    const { view } = await graphViewFixture(true, {
      ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), defaultDimension: dimension, largeGraphThreshold: threshold,
    });
    document.body.append(view.contentEl);
    try {
      const originalCanvas = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
      const search = searchInput(view);
      search.focus();
      for (let index = 0; index < 3; index += 1) {
        search.value = "Deep";
        search.dispatchEvent(new Event("input", { bubbles: true }));
        search.value = "";
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const previousSurface = view.contentEl.querySelector(".folder-nodes-node-graph-scroll");
      view.refresh();
      await vi.waitFor(() => expect(view.contentEl.querySelector(".folder-nodes-node-graph-scroll")).not.toBe(previousSurface));
      expect(searchInput(view)).toBe(search);
      expect(document.activeElement).toBe(search);
      view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-reset']")!.click();
      const detachedTransform = originalCanvas?.style.transform;
      view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-in']")!.click();
      const internal = view as unknown as { camera: NodeGraphCamera; canvasRenderer: { currentZoom: () => number } | null };
      const zoom = internal.canvasRenderer?.currentZoom() ?? (dimension === "3d" ? internal.camera.zoom
        : new DOMMatrix(view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas")!.style.transform).a);
      expect(zoom).toBeCloseTo(1.2, 6);
      expect(originalCanvas?.style.transform).toBe(detachedTransform);
    } finally { view.contentEl.remove(); }
  });

  it("updates retained toolbar link counts during search and metadata refresh", async () => {
    const snapshot = nodeGraphSnapshot();
    snapshot.links.clear();
    snapshot.links.set("Work/A/One", new Set(["Work/B"]));
    const dependencies = graphViewDependencies(snapshot);
    const view = new FolderNodeGraphView({ app: dependencies.app } as never, dependencies.service, dependencies.options);
    openViews.push(view);
    await view.onOpen();
    document.body.append(view.contentEl);
    try {
      view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")!.click();
      const summary = () => view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-link-summary")!;
      expect(summary().textContent).toContain("No visible links");
      const search = searchInput(view);
      search.focus();
      search.value = "Deep";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      expect(summary().textContent).toBe("Visible links: 1");
      expect(summary().classList.contains("is-empty")).toBe(false);
      snapshot.links.clear();
      (snapshot as unknown as { revision: number }).revision += 1;
      view.refresh();
      await vi.waitFor(() => expect(summary().textContent).toContain("No visible links"));
      expect(summary().classList.contains("is-empty")).toBe(true);
      search.value = "";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      expect(searchInput(view)).toBe(search);
      expect(document.activeElement).toBe(search);
    } finally { view.contentEl.remove(); }
  });

  it("synchronizes retained search and scope controls when their subtree is deleted", async () => {
    const { view, snapshot } = await graphViewFixture();
    view.setGraphScope({ mode: "subtree", rootPath: "Work" });
    document.body.append(view.contentEl);
    try {
      const search = searchInput(view);
      search.focus();
      search.value = "Deep";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      view.removePathState("Work");
      for (const path of snapshot.records.keys()) if (path === "Work" || path.startsWith("Work/")) snapshot.records.delete(path);
      (snapshot as unknown as { revision: number }).revision += 1;
      view.refresh();
      await vi.waitFor(() => expect(view.contentEl.querySelector(".folder-nodes-node-graph-scope")?.getAttribute("data-node-graph-scope")).toBe("global"));
      expect(searchInput(view)).toBe(search);
      expect(search.value).toBe("");
      expect(document.activeElement).toBe(search);
      expect(view.contentEl.querySelector(".folder-nodes-node-graph-scope-path")?.textContent).toBe("Current scope: Global");
      expect(view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-scope-button")?.disabled).toBe(true);
    } finally { view.contentEl.remove(); }
  });

  it("reprojects displayed DOM 3D nodes and edges after restoring a Canvas camera", async () => {
    const { view, settings } = await graphViewFixture(true, {
      ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), defaultDimension: "3d", largeGraphThreshold: 1,
    });
    const internal = view as unknown as {
      camera: NodeGraphCamera;
      canvasRenderer: { restoreViewportState: (state: unknown) => void; captureViewportState: () => object } | null;
      threeDPoints: NodeGraphPoint3D[];
      threeDViewport: { width: number; height: number };
      projected3D: Map<string, { x: number; y: number; scale: number }>;
      update3DProjection: () => void;
    };
    const camera = { panX: 100, panY: 80, pitch: 0.3, yaw: 0.7, zoom: 1.8 };
    const renderer = internal.canvasRenderer!;
    renderer.restoreViewportState({ ...renderer.captureViewportState(), camera3D: camera });
    settings.largeGraphThreshold = 500;
    view.refresh();
    await vi.waitFor(() => expect(internal.canvasRenderer).toBeNull());
    const expected = projectNodeGraph3D(internal.threeDPoints, camera, internal.threeDViewport.width, internal.threeDViewport.height);
    for (const point of expected) {
      expect(internal.projected3D.get(point.id)).toMatchObject(point);
      expect(Number.parseFloat(graphNode(view, point.id).style.left)).toBeCloseTo(point.x, 6);
      expect(Number.parseFloat(graphNode(view, point.id).style.top)).toBeCloseTo(point.y, 6);
    }
    const edgeGeometry = [...view.contentEl.querySelectorAll(".folder-nodes-node-graph-edges path")].map((edge) => edge.getAttribute("d"));
    internal.update3DProjection();
    expect([...view.contentEl.querySelectorAll(".folder-nodes-node-graph-edges path")].map((edge) => edge.getAttribute("d"))).toEqual(edgeGeometry);
  });

  it.each(["refresh", "links"] as const)("keeps DOM 3D projections consistent with an active search after %s", async (action) => {
    const { view } = await graphViewFixture(true, { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), defaultDimension: "3d" });
    const search = searchInput(view);
    search.value = "Deep";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const internal = view as unknown as {
      camera: NodeGraphCamera; threeDPoints: NodeGraphPoint3D[]; threeDViewport: { width: number; height: number };
      projected3D: Map<string, object>; update3DProjection: () => void;
    };
    internal.camera = { panX: 71, panY: 63, pitch: 0.2, yaw: -0.5, zoom: 1.3 };
    internal.update3DProjection();
    const camera = { ...internal.camera };
    if (action === "links") view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle")!.click();
    else {
      const previousSurface = view.contentEl.querySelector(".folder-nodes-node-graph-scroll");
      view.refresh();
      await vi.waitFor(() => expect(view.contentEl.querySelector(".folder-nodes-node-graph-scroll")).not.toBe(previousSurface));
    }
    expect(internal.camera).toEqual(camera);
    for (const point of projectNodeGraph3D(internal.threeDPoints, camera, internal.threeDViewport.width, internal.threeDViewport.height)) {
      expect(internal.projected3D.get(point.id)).toMatchObject(point);
      expect(Number.parseFloat(graphNode(view, point.id).style.left)).toBeCloseTo(point.x, 6);
    }
  });

  it("updates retained scope names and localized controls without changing the live search editor", async () => {
    const { view, snapshot } = await graphViewFixture();
    view.setGraphScope({ mode: "subtree", rootPath: "Work" });
    document.body.append(view.contentEl);
    try {
      const search = searchInput(view);
      search.focus();
      search.value = "Deep";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      search.setSelectionRange(2, 2);
      view.remapPathState("Work", "Projects");
      for (const [path, recordValue] of [...snapshot.records]) {
        if (path !== "Work" && !path.startsWith("Work/")) continue;
        const nextPath = `Projects${path.slice(4)}`;
        snapshot.records.delete(path);
        snapshot.records.set(nextPath, {
          ...recordValue, path: nextPath, label: path === "Work" ? "Projects" : recordValue.label,
          parentPath: recordValue.parentPath?.replace(/^Work/u, "Projects") ?? null,
          notePath: recordValue.notePath?.replace(/^Work/u, "Projects") ?? null,
        });
      }
      snapshot.links.clear();
      (snapshot as unknown as { revision: number }).revision += 1;
      view.refresh();
      await vi.waitFor(() => expect(view.contentEl.querySelector(".folder-nodes-node-graph-scope-path")?.textContent).toBe("Current scope: Projects's subtree"));
      expect(searchInput(view)).toBe(search);
      expect(document.activeElement).toBe(search);
      expect(search.value).toBe("Deep");
      expect(search.selectionStart).toBe(2);
      const priorPlaceholder = search.placeholder;
      setLanguage("zh-CN");
      view.refresh();
      await vi.waitFor(() => expect(search.placeholder).not.toBe(priorPlaceholder));
      expect(view.contentEl.querySelector(".folder-nodes-node-graph-title")?.textContent).toBe(t("nodeGraph"));
      expect(view.contentEl.querySelector(".folder-nodes-node-graph-search-clear")?.getAttribute("aria-label")).toBe(t("nodeGraphClearSearch"));
      expect(searchInput(view)).toBe(search);
      expect(search.selectionStart).toBe(2);
    } finally { view.contentEl.remove(); }
  });

  it("releases large transient graph and search state on close", async () => {
    const fixture = await graphViewFixture();
    fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-range-button")?.click();
    lastMenu().items[3]?.click?.();
    const search = searchInput(fixture.view);
    search.value = "Deep";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await fixture.view.onClose();

    const internals = fixture.view as unknown as {
      currentExpansion: { readonly expandedIds: ReadonlySet<string> };
      expansionSession: { readonly scopes: ReadonlyMap<string, unknown> };
      searchQuery: string;
      searchResultsCache: unknown;
      searchSnapshot: unknown;
    };
    expect(internals.currentExpansion.expandedIds.size).toBe(0);
    expect(internals.expansionSession.scopes.size).toBe(0);
    expect(internals.searchQuery).toBe("");
    expect(internals.searchResultsCache).toBeNull();
    expect(internals.searchSnapshot).toBeNull();
    expect(fixture.view.contentEl.childElementCount).toBe(0);
  });
});

describe("Node Graph host key scope", () => {
  async function keyFixture(kind: "canvas" | "overlay" | "dom" | "dom-handle" | "overlay-handle") {
    const context = Object.fromEntries(["arc", "beginPath", "bezierCurveTo", "clearRect", "clip", "roundRect", "fill", "fillRect", "fillText", "drawImage",
      "lineTo", "moveTo", "restore", "save", "setLineDash", "setTransform", "stroke", "strokeRect"].map((name) => [name, vi.fn()]));
    context.measureText = vi.fn(() => ({ width: 20 }));
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const imageSource = vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(() => undefined);
    const fixture = await graphViewFixture(true, { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: kind.startsWith("dom") ? 500 : 1 });
    document.body.append(fixture.view.containerEl);
    fixture.view.setFocus("Work");
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    const target = kind === "dom" ? nodeBody(fixture.view, "Work") : kind === "dom-handle" ? expandHandle(fixture.view, "Work")
      : fixture.view.contentEl.querySelector<HTMLElement>(kind === "canvas" ? "canvas" : kind === "overlay"
        ? ".folder-nodes-node-graph-focus-overlay-body" : ".folder-nodes-node-graph-focus-overlay-toggle");
    if (target === null) throw new Error("Missing graph key target");
    target.focus();
    const scope = fixture.view.scope as unknown as MockScope;
    return { ...fixture, target, scope, dispose: async () => {
      await fixture.view.onClose(); fixture.view.containerEl.remove(); getContext.mockRestore(); imageSource.mockRestore();
    } };
  }

  function dispatchScopeKey(scope: MockScope, target: HTMLElement, init: KeyboardEventInit) {
    const owner = target.ownerDocument.defaultView!;
    const capture = (event: KeyboardEvent): void => {
      if (scope.handleKey(event) === false) { event.preventDefault(); event.stopPropagation(); }
    };
    owner.addEventListener("keydown", capture, true);
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    try { target.dispatchEvent(event); } finally { owner.removeEventListener("keydown", capture, true); }
    return event;
  }

  it.each((["canvas", "overlay", "dom"] as const).flatMap((kind) =>
    (["handled", "declined", "unbound"] as const).map((parent) => ({ kind, parent }))))("leaves unsupported $kind chords untouched through a $parent parent and target", async ({ kind, parent }) => {
    const f = await keyFixture(kind);
    const parentKey = vi.fn(() => parent === "handled" ? false : undefined);
    if (parent !== "unbound") f.app.scope.register(null, null, parentKey);
    const targetKey = vi.fn();
    f.target.addEventListener("keydown", targetKey);
    try {
      const chords: KeyboardEventInit[] = [
        { key: "Enter", altKey: true }, { key: "Enter", shiftKey: true },
        { key: "Enter", ctrlKey: true, metaKey: true }, { key: "Enter", ctrlKey: true, altKey: true },
        { key: "Enter", ctrlKey: true, shiftKey: true }, { key: "Enter", metaKey: true, shiftKey: true },
        { key: "Enter", altKey: true, shiftKey: true }, { key: " ", ctrlKey: true },
        { key: " ", metaKey: true }, { key: " ", altKey: true },
      ];
      for (const chord of chords) {
        parentKey.mockClear(); targetKey.mockClear();
        const event = dispatchScopeKey(f.scope, f.target, chord);
        expect(parentKey).toHaveBeenCalledTimes(parent === "unbound" ? 0 : 1);
        expect(targetKey).toHaveBeenCalledTimes(parent === "handled" ? 0 : 1);
        expect(event.defaultPrevented).toBe(parent === "handled");
        expect(f.openFolderNode).not.toHaveBeenCalled();
      }
    } finally { await f.dispose(); }
  });

  it.each(["canvas", "overlay", "dom"] as const)("keeps plain activation and exact Mod activation for %s", async (kind) => {
    const f = await keyFixture(kind);
    const parentKey = vi.fn(() => undefined);
    f.app.scope.register(null, null, parentKey);
    try {
      for (const chord of [{ key: "Enter" }, { key: " " }, { key: "Enter", ctrlKey: true }, { key: "Enter", metaKey: true }]) {
        parentKey.mockClear(); f.openFolderNode.mockClear();
        const event = dispatchScopeKey(f.scope, f.target, chord);
        const spaceOnDom = chord.key === " " && kind === "dom";
        const newLeaf = "ctrlKey" in chord || "metaKey" in chord;
        if (spaceOnDom) expect(f.openFolderNode).not.toHaveBeenCalled();
        else expect(f.openFolderNode).toHaveBeenCalledExactlyOnceWith("Work", newLeaf);
        expect(event.defaultPrevented).toBe(!spaceOnDom);
        expect(parentKey).toHaveBeenCalledTimes(newLeaf ? 0 : 1);
      }
    } finally { await f.dispose(); }
  });

  it.each(["canvas", "overlay", "dom"] as const)("refuses repeat and composition during plain %s activation", async (kind) => {
    const f = await keyFixture(kind);
    try {
      for (const flags of [{ repeat: true }, { isComposing: true }]) {
        const event = dispatchScopeKey(f.scope, f.target, { key: "Enter", ...flags });
        expect(event.defaultPrevented).toBe(true);
        expect(f.openFolderNode).not.toHaveBeenCalled();
      }
    } finally { await f.dispose(); }
  });

  it.each(["dom-handle", "overlay-handle"] as const)("does not reinterpret modified chords on a %s after parent decline", async (kind) => {
    const f = await keyFixture(kind);
    const parentKey = vi.fn(() => undefined);
    f.app.scope.register(null, null, parentKey);
    try {
      for (const chord of [{ key: "Enter", altKey: true, shiftKey: true }, { key: " ", altKey: true, ctrlKey: true },
        { key: "Enter", ctrlKey: true, metaKey: true }]) {
        parentKey.mockClear();
        const event = dispatchScopeKey(f.scope, f.target, chord);
        expect(parentKey).toHaveBeenCalledOnce();
        expect(event.defaultPrevented).toBe(false);
        expect(f.view.contentEl.querySelector("[data-node-path='Work/A/One/Deep']")).toBeNull();
        expect(f.openFolderNode).not.toHaveBeenCalled();
      }
    } finally { await f.dispose(); }
  });

  it("leaves retained DOM targets inert after close and after replacement", async () => {
    const f = await keyFixture("dom");
    try {
      const old = f.target;
      await f.view.onClose();
      dispatchScopeKey(f.scope, old, { key: "Enter" });
      expect(f.openFolderNode).not.toHaveBeenCalled();
      await f.view.onOpen();
      nodeBody(f.view, "Work").focus();
      dispatchScopeKey(f.scope, old, { key: "Enter" });
      expect(f.openFolderNode).not.toHaveBeenCalled();
      dispatchScopeKey(f.scope, nodeBody(f.view, "Work"), { key: "Enter" });
      expect(f.openFolderNode).toHaveBeenCalledExactlyOnceWith("Work", false);
    } finally { await f.dispose(); }
  });

  it.each(["dom-handle", "overlay-handle"] as const)("preserves pure Alt+Space and rejects unsupported keyboard clicks on %s", async (kind) => {
    const f = await keyFixture(kind);
    const handle = () => kind === "dom-handle" ? expandHandle(f.view, "Work")
      : f.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-focus-overlay-toggle")!;
    try {
      const before = handle().getAttribute("aria-expanded");
      for (const modifiers of [{ shiftKey: true }, { ctrlKey: true }, { ctrlKey: true, metaKey: true }, { altKey: true, shiftKey: true }]) {
        handle().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0, ...modifiers }));
        expect(handle().getAttribute("aria-expanded")).toBe(before);
      }
      dispatchScopeKey(f.scope, handle(), { key: " ", altKey: true });
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      const renderer = (f.view as unknown as { canvasRenderer: { data: { records: ReadonlyMap<string, unknown> } } | null }).canvasRenderer;
      expect(renderer === null ? f.view.contentEl.querySelector("[data-node-path='Work/A/One/Deep']") !== null
        : renderer.data.records.has("Work/A/One/Deep")).toBe(true);
      const expanded = handle().getAttribute("aria-expanded");
      handle().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1, shiftKey: true }));
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      expect(handle().getAttribute("aria-expanded")).not.toBe(expanded);
      handle().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      expect(handle().getAttribute("aria-expanded")).toBe(expanded);
    } finally { await f.dispose(); }
  });

  it("keeps unsupported Canvas chords from selecting the first node", async () => {
    const f = await keyFixture("canvas");
    try {
      f.view.setFocus(null);
      for (const chord of [{ key: "Enter", altKey: true }, { key: "Enter", ctrlKey: true, metaKey: true }]) {
        dispatchScopeKey(f.scope, f.target, chord);
        expect(f.view.getState().focus).toBeNull();
        expect(f.openFolderNode).not.toHaveBeenCalled();
      }
    } finally { await f.dispose(); }
  });

  it("routes the full event chain in an adopted owning document", async () => {
    const f = await keyFixture("dom");
    const popup = new Window();
    const owner = popup.document as unknown as Document;
    owner.body.append(owner.adoptNode(f.view.containerEl));
    const unrelated = document.body.createEl("input");
    unrelated.focus(); f.target.focus();
    try {
      expect(document.activeElement).toBe(unrelated);
      dispatchScopeKey(f.scope, f.target, { key: "Enter", shiftKey: true });
      expect(f.openFolderNode).not.toHaveBeenCalled();
      dispatchScopeKey(f.scope, f.target, { key: "Enter", metaKey: true });
      expect(f.openFolderNode).toHaveBeenCalledExactlyOnceWith("Work", true);
    } finally { unrelated.remove(); await f.dispose(); await popup.happyDOM.close(); }
  });

  it.each(["canvas", "overlay", "dom"] as const)("routes Mod+Enter before the global hotkey for %s focus", async (kind) => {
    const context = Object.fromEntries(["arc", "beginPath", "bezierCurveTo", "clearRect", "clip", "roundRect", "fill", "fillRect", "fillText", "drawImage",
      "lineTo", "moveTo", "restore", "save", "setLineDash", "setTransform", "stroke", "strokeRect"].map((name) => [name, vi.fn()]));
    context.measureText = vi.fn(() => ({ width: 20 }));
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const imageSource = vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(() => undefined);
    const fixture = await graphViewFixture(true, { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: kind === "dom" ? 500 : 1 });
    document.body.append(fixture.view.containerEl);
    fixture.view.setFocus("Work");
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    const renderer = (fixture.view as unknown as { canvasRenderer: NodeGraphCanvasRenderer | null }).canvasRenderer;
    const canvas = fixture.view.contentEl.querySelector<HTMLCanvasElement>("canvas");
    const tooltip = fixture.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas-tooltip");
    if (renderer !== null && canvas !== null) {
      const point = renderer.nodeScreenPosition("Work")!;
      const move = new PointerEvent("pointermove", { pointerType: "mouse" });
      Object.defineProperties(move, { offsetX: { value: point.x }, offsetY: { value: point.y } });
      canvas.dispatchEvent(move);
      expect(tooltip?.hidden).toBe(false);
    }
    const target = kind === "dom" ? nodeBody(fixture.view, "Work") : kind === "canvas" ? canvas
      : fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-focus-overlay-body");
    if (target === null) throw new Error("Missing graph key target");
    target.focus();
    const globalOpen = vi.fn(() => false);
    fixture.app.scope.register(["Mod"], "Enter", globalOpen);
    fixture.openFolderNode.mockImplementation(async () => { if (tooltip !== null) expect(tooltip.hidden).toBe(true); });
    const capture = (event: KeyboardEvent): void => {
      const scope = (fixture.view.scope ?? fixture.app.scope) as unknown as MockScope;
      if (scope.handleKey(event) === false) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("keydown", capture, true);
    const event = new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true });
    try {
      target.dispatchEvent(event);
      expect(fixture.openFolderNode).toHaveBeenCalledExactlyOnceWith("Work", true);
      expect(globalOpen).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(true);
    } finally { window.removeEventListener("keydown", capture, true); fixture.view.containerEl.remove(); getContext.mockRestore(); imageSource.mockRestore(); }
  });

  it.each(["search", "toolbar", "expand", "icon", "details", "other-view"])("preserves parent Mod+Enter for %s focus", async (kind) => {
    const fixture = await graphViewFixture();
    document.body.append(fixture.view.containerEl);
    const target = kind === "search" ? fixture.view.contentEl.querySelector<HTMLInputElement>("input[type='search']")
      : kind === "toolbar" ? fixture.view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-in']")
      : kind === "expand" ? expandHandle(fixture.view, "Work")
      : kind === "icon" ? graphNode(fixture.view, "Work").querySelector<HTMLButtonElement>(".folder-nodes-node-graph-node-icon-handle")
      : (kind === "other-view" ? document.body : fixture.view.contentEl).createEl("button");
    if (target === null) throw new Error("Missing non-open key target");
    const globalOpen = vi.fn(() => false);
    fixture.app.scope.register(["Mod"], "Enter", globalOpen);
    try {
      target.focus();
      const scope = fixture.view.scope as unknown as MockScope;
      expect(scope.handlers[0]).toMatchObject({ modifiers: null, key: null });
      scope.handleKey(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, cancelable: true }));
      expect(globalOpen).toHaveBeenCalledOnce();
      expect(fixture.openFolderNode).not.toHaveBeenCalled();
    } finally { if (kind === "other-view") target.remove(); fixture.view.containerEl.remove(); }
  });

  it.each(["repeat", "composition"])("consumes a graph chord without opening during %s", async (kind) => {
    const fixture = await graphViewFixture();
    document.body.append(fixture.view.containerEl);
    nodeBody(fixture.view, "Work").focus();
    const globalOpen = vi.fn(() => false);
    fixture.app.scope.register(["Mod"], "Enter", globalOpen);
    try {
      const scope = fixture.view.scope as unknown as MockScope;
      expect(scope.handleKey(new KeyboardEvent("keydown", { key: "Enter", metaKey: true,
        repeat: kind === "repeat", isComposing: kind === "composition", cancelable: true }))).toBe(false);
      expect(fixture.openFolderNode).not.toHaveBeenCalled();
      expect(globalOpen).not.toHaveBeenCalled();
    } finally { fixture.view.containerEl.remove(); }
  });

  it("keeps one scoped handler across close and reopen and leaves closed views inert", async () => {
    const fixture = await graphViewFixture();
    document.body.append(fixture.view.containerEl);
    const scope = fixture.view.scope as unknown as MockScope;
    const globalOpen = vi.fn(() => false);
    fixture.app.scope.register(["Mod"], "Enter", globalOpen);
    await fixture.view.onClose();
    try {
      scope.handleKey(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, cancelable: true }));
      expect(globalOpen).toHaveBeenCalledOnce();
      expect(fixture.openFolderNode).not.toHaveBeenCalled();
      await fixture.view.onOpen();
      nodeBody(fixture.view, "Work").focus();
      scope.handleKey(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, cancelable: true }));
      expect(fixture.openFolderNode).toHaveBeenCalledExactlyOnceWith("Work", true);
      expect(scope.handlers).toHaveLength(1);
    } finally { fixture.view.containerEl.remove(); }
  });

  it("uses the focused element in the view's owning document", async () => {
    const fixture = await graphViewFixture();
    const popup = new Window();
    const owner = popup.document as unknown as Document;
    owner.body.append(owner.adoptNode(fixture.view.containerEl));
    const unrelated = document.body.createEl("input");
    unrelated.focus();
    try {
      nodeBody(fixture.view, "Work").focus();
      expect(document.activeElement).toBe(unrelated);
      const scope = fixture.view.scope as unknown as MockScope;
      scope.handleKey(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, cancelable: true }));
      expect(fixture.openFolderNode).toHaveBeenCalledExactlyOnceWith("Work", true);
    } finally { unrelated.remove(); fixture.view.containerEl.remove(); await popup.happyDOM.close(); }
  });

  it.each(["overlay", "dom"] as const)("routes Alt+Enter only for the existing %s expansion handle", async (kind) => {
    const context = Object.fromEntries(["arc", "beginPath", "bezierCurveTo", "clearRect", "clip", "roundRect", "fill", "fillRect", "fillText", "drawImage",
      "lineTo", "moveTo", "restore", "save", "setLineDash", "setTransform", "stroke", "strokeRect"].map((name) => [name, vi.fn()]));
    context.measureText = vi.fn(() => ({ width: 20 }));
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const imageSource = vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(() => undefined);
    const fixture = await graphViewFixture(true, { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: kind === "dom" ? 500 : 1 });
    document.body.append(fixture.view.containerEl);
    const renderer = () => (fixture.view as unknown as { canvasRenderer: NodeGraphCanvasRenderer | null }).canvasRenderer;
    const deepVisible = () => kind === "dom" ? fixture.view.contentEl.querySelector("[data-node-path='Work/A/One/Deep']") !== null
      : (renderer() as unknown as { data: { records: ReadonlyMap<string, unknown> } }).data.records.has("Work/A/One/Deep");
    const globalFollow = vi.fn(() => false);
    fixture.app.scope.register(["Alt"], "Enter", globalFollow);
    fixture.view.setFocus("Work");
    try {
      expect(deepVisible()).toBe(false);
      for (const expanded of [true, false]) {
        await new Promise((resolve) => window.requestAnimationFrame(resolve));
        if (kind === "overlay") renderer()!.focusToggle();
        const target = kind === "dom" ? expandHandle(fixture.view, "Work")
          : fixture.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-focus-overlay-toggle")!;
        target.focus();
        const capture = (event: KeyboardEvent): void => {
          const scope = (fixture.view.scope ?? fixture.app.scope) as unknown as MockScope;
          if (scope.handleKey(event) === false) { event.preventDefault(); event.stopPropagation(); }
        };
        window.addEventListener("keydown", capture, true);
        try { target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true, cancelable: true })); }
        finally { window.removeEventListener("keydown", capture, true); }
        expect(deepVisible()).toBe(expanded);
      }
      expect(globalFollow).not.toHaveBeenCalled();
      expect(fixture.openFolderNode).not.toHaveBeenCalled();
    } finally { fixture.view.containerEl.remove(); getContext.mockRestore(); imageSource.mockRestore(); }
  });

  it.each(["body", "canvas", "search", "toolbar", "icon"])("keeps Alt+Enter in the parent scope for %s focus", async (kind) => {
    const fixture = await graphViewFixture(true, { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: kind === "canvas" ? 1 : 500 });
    document.body.append(fixture.view.containerEl);
    const target = kind === "canvas" ? fixture.view.contentEl.querySelector<HTMLCanvasElement>("canvas")
      : kind === "body" ? nodeBody(fixture.view, "Work")
      : kind === "search" ? fixture.view.contentEl.querySelector<HTMLInputElement>("input[type='search']")
      : kind === "toolbar" ? fixture.view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-in']")
      : graphNode(fixture.view, "Work").querySelector<HTMLButtonElement>(".folder-nodes-node-graph-node-icon-handle");
    const globalFollow = vi.fn(() => false);
    fixture.app.scope.register(["Alt"], "Enter", globalFollow);
    try {
      if (target === null) throw new Error("Missing Alt fallthrough target");
      target.focus();
      const scope = fixture.view.scope as unknown as MockScope;
      scope.handleKey(new KeyboardEvent("keydown", { key: "Enter", altKey: true, cancelable: true }));
      expect(globalFollow).toHaveBeenCalledOnce();
      expect(fixture.openFolderNode).not.toHaveBeenCalled();
    } finally { fixture.view.containerEl.remove(); }
  });

  it.each(["repeat", "composition"])("blocks native Alt+Space activation during %s on a DOM handle", async (kind) => {
    const fixture = await graphViewFixture();
    document.body.append(fixture.view.containerEl);
    const event = new KeyboardEvent("keydown", { key: " ", altKey: true, repeat: kind === "repeat",
      isComposing: kind === "composition", bubbles: true, cancelable: true });
    try {
      expandHandle(fixture.view, "Work").dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(fixture.view.contentEl.querySelector("[data-node-path='Work/A/One/Deep']")).toBeNull();
      expect(fixture.openFolderNode).not.toHaveBeenCalled();
    } finally { fixture.view.containerEl.remove(); }
  });
});

interface MutableNodeGraphIndexSnapshot extends NodeGraphIndexSnapshot {
  readonly links: Map<string, Set<string>>;
  readonly records: Map<string, NodeGraphIndexRecord>;
}

function nodeGraphSnapshot(): MutableNodeGraphIndexSnapshot {
  const records = [
    record("", "Test Vault", null, "Test Vault.md"),
    record("Work", "Work", "", "Work/Work.md"),
    record("Work/A", "A", "Work", "Work/A/A.md"),
    record("Work/A/One", "One", "Work/A", "Work/A/One/One.md"),
    record("Work/A/One/Deep", "Deep", "Work/A/One", "Work/A/One/Deep/Deep.md"),
    record("Work/A/Two", "Two", "Work/A", "Work/A/Two/Two.md"),
    record("Work/B", "B", "Work", "Work/B/B.md"),
    record("Personal", "Personal", "", "Personal/Personal.md"),
    record("Personal/Home", "Home", "Personal", "Personal/Home/Home.md"),
  ];
  return {
    links: new Map([
      ["Work", new Set(["Personal/Home"])],
      ["Work/A", new Set(["Personal/Home"])],
      ["Work/A/One", new Set(["Work/B"])],
    ]),
    records: new Map(records.map((value) => [value.path, value])),
    revision: 1,
  };
}

function graphViewDependencies(snapshot = nodeGraphSnapshot(), settings = structuredClone(DEFAULT_NODE_GRAPH_SETTINGS)) {
  const openFolderNode = vi.fn(async () => undefined);
  const onNodeMenu = vi.fn();
  const getIndexSnapshot = vi.fn(() => snapshot);
  const requestSaveLayout = vi.fn();
  const app = { scope: new MockScope(), vault: { getName: () => "Test Vault" }, workspace: { requestSaveLayout } };
  const service = { openFolderNode };
  const options = { getIndexSnapshot, getSettings: () => settings, onNodeMenu };
  return { app, getIndexSnapshot, onNodeMenu, openFolderNode, options, requestSaveLayout, service, settings, snapshot };
}

async function graphViewFixture(open = true, settings: NodeGraphSettings = structuredClone(DEFAULT_NODE_GRAPH_SETTINGS)) {
  const dependencies = graphViewDependencies(nodeGraphSnapshot(), settings);
  const view = new FolderNodeGraphView({ app: dependencies.app } as never, dependencies.service, dependencies.options);
  openViews.push(view);
  if (open) await view.onOpen();
  return { ...dependencies, view };
}

function record(path: string, label: string, parentPath: string | null, notePath: string): NodeGraphIndexRecord {
  return { label, notePath, parentPath, path, visual: FALLBACK };
}

function graphNode(view: FolderNodeGraphView, path: string): HTMLElement {
  const node = view.contentEl.querySelector<HTMLElement>(`[data-node-path='${path}']`);
  if (node === null) throw new Error(`Missing graph node: ${path}`);
  return node;
}

function nodeBody(view: FolderNodeGraphView, path: string): HTMLButtonElement {
  const body = graphNode(view, path).querySelector<HTMLButtonElement>(".folder-nodes-node-graph-node-body");
  if (body === null) throw new Error(`Missing graph node body: ${path}`);
  return body;
}

function expandHandle(view: FolderNodeGraphView, path: string): HTMLButtonElement {
  const handle = graphNode(view, path).querySelector<HTMLButtonElement>(".folder-nodes-node-graph-node-expand-handle");
  if (handle === null) throw new Error(`Missing graph expand handle: ${path}`);
  return handle;
}

function scopeButton(view: FolderNodeGraphView, action: "local" | "subtree"): HTMLButtonElement {
  const button = view.contentEl.querySelector<HTMLButtonElement>(`[data-node-graph-scope-action='${action}']`);
  if (button === null) throw new Error(`Missing graph scope button: ${action}`);
  return button;
}

function searchInput(view: FolderNodeGraphView): HTMLInputElement {
  const input = view.contentEl.querySelector<HTMLInputElement>(".folder-nodes-node-graph-search input");
  if (input === null) throw new Error("Missing native Node Graph search input");
  return input;
}

function visiblePaths(view: FolderNodeGraphView): string[] {
  return [...view.contentEl.querySelectorAll<HTMLElement>(".folder-nodes-node-graph-node")]
    .map(({ dataset }) => dataset.nodePath ?? "missing");
}

function expectVisible(view: FolderNodeGraphView, paths: readonly string[]): void {
  expect(new Set(visiblePaths(view))).toEqual(new Set(paths));
}

interface MockMenu {
  readonly items: Array<{ readonly click: (() => void) | null; readonly title: string }>;
}

function lastMenu(): MockMenu {
  const menu = (Menu as unknown as { lastCreated: MockMenu | null }).lastCreated;
  if (menu === null) throw new Error("Expected a Node Graph range menu");
  return menu;
}

describe("viewport camera boundaries", () => {
  it("keeps an off-center small-graph point under Ctrl-wheel with bounded browser scrolling", async () => {
    const { view } = await graphViewFixture();
    const surface = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll")!;
    const stage = surface.querySelector<HTMLElement>(".folder-nodes-node-graph-stage")!;
    const canvas = stage.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas")!;
    Object.defineProperties(surface, { clientWidth: { configurable: true, value: 1600 }, clientHeight: { configurable: true, value: 1200 } });
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1600, height: 1200 } as DOMRect);
    let left = 0;
    let top = 0;
    Object.defineProperties(surface, {
      scrollLeft: { configurable: true, get: () => left, set: (value: number) => { left = Math.min(Math.max(0, value), Math.max(0, Number.parseFloat(stage.style.width) - 1600)); } },
      scrollTop: { configurable: true, get: () => top, set: (value: number) => { top = Math.min(Math.max(0, value), Math.max(0, Number.parseFloat(stage.style.height) - 1200)); } },
    });
    view.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='fit']")!.click();
    const root = graphNode(view, "");
    const worldX = Number.parseFloat(root.style.left) + Number.parseFloat(root.style.width) / 2;
    const worldY = Number.parseFloat(root.style.top) + Number.parseFloat(root.style.height) / 2;
    const point = () => ({
      x: worldX * new DOMMatrix(canvas.style.transform).a + Number.parseFloat(canvas.style.left) - surface.scrollLeft,
      y: worldY * new DOMMatrix(canvas.style.transform).a + Number.parseFloat(canvas.style.top) - surface.scrollTop,
    });
    const before = point();
    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: before.x, clientY: before.y, deltaY: -120 });
    Object.defineProperties(wheel, { ctrlKey: { value: true }, clientX: { value: before.x }, clientY: { value: before.y } });
    surface.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(point().x).toBeCloseTo(before.x, 5);
    expect(point().y).toBeCloseTo(before.y, 5);
  });

  it.each([0.38, 1, 6, 8])("preserves positive Canvas pan and zoom %s through a DOM round trip", async (zoom) => {
    const { view, settings } = await graphViewFixture(true, { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: 1 });
    const internal = view as unknown as {
      canvasRenderer: { captureViewportState: () => { camera2D: { panX: number; panY: number; zoom: number } }; restoreViewportState: (state: unknown) => void };
      captureViewportState: () => unknown;
      restoreViewportState: (state: unknown) => void;
    };
    const camera = internal.canvasRenderer.captureViewportState();
    internal.canvasRenderer.restoreViewportState({ ...camera, camera2D: { zoom, panX: 300, panY: 200 } });
    const state = internal.captureViewportState();
    settings.largeGraphThreshold = 500;
    await view.onOpen();
    const surface = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll")!;
    Object.defineProperties(surface, { clientWidth: { configurable: true, value: 800 }, clientHeight: { configurable: true, value: 600 } });
    internal.restoreViewportState(state);
    const canvas = surface.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas")!;
    expect(Number.parseFloat(canvas.style.left) - surface.scrollLeft).toBeCloseTo(300, 5);
    expect(Number.parseFloat(canvas.style.top) - surface.scrollTop).toBeCloseTo(200, 5);
    expect(new DOMMatrix(canvas.style.transform).a).toBeCloseTo(zoom, 6);
    const domState = internal.captureViewportState();
    settings.largeGraphThreshold = 1;
    await view.onOpen();
    internal.restoreViewportState(domState);
    expect(internal.canvasRenderer.captureViewportState().camera2D).toEqual({ zoom, panX: 300, panY: 200 });
  });

  it("DOM 3D pinch follows the moving midpoint without rotating or opening nodes", async () => {
    const { view, openFolderNode } = await graphViewFixture();
    [...view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")]
      .find((button) => button.textContent === "3D")!.click();
    const internal = view as unknown as { camera: NodeGraphCamera; threeDPoints: NodeGraphPoint3D[];
      threeDViewport: { width: number; height: number }; pointers: Map<number, unknown> };
    internal.camera = { ...defaultNodeGraphCamera(), zoom: 0.8, panX: 35, panY: -20 };
    internal.threeDViewport = { width: 800, height: 600 };
    const target = projectNodeGraph3D(internal.threeDPoints, internal.camera, 800, 600)[0]!;
    const surface = view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll")!;
    const initial = { ...internal.camera };
    const pointer = (type: string, id: number, x: number, y: number): void => {
      surface.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: "touch", clientX: x, clientY: y }));
    };
    pointer("pointerdown", 1, target.x - 20, target.y);
    pointer("pointerdown", 2, target.x + 20, target.y);
    pointer("pointermove", 1, target.x - 25, target.y + 20);
    pointer("pointermove", 2, target.x + 55, target.y + 20);
    const after = projectNodeGraph3D(internal.threeDPoints, internal.camera, 800, 600)[0]!;
    expect(after.x).toBeCloseTo(target.x + 15, 5);
    expect(after.y).toBeCloseTo(target.y + 20, 5);
    expect(internal.camera.zoom).toBeCloseTo(1.6, 6);
    expect(internal.camera.yaw).toBe(initial.yaw);
    expect(internal.camera.pitch).toBe(initial.pitch);
    pointer("pointerup", 1, target.x - 25, target.y + 20);
    pointer("pointercancel", 2, target.x + 55, target.y + 20);
    expect(internal.pointers.size).toBe(0);
    expect(openFolderNode).not.toHaveBeenCalled();
  });
});
