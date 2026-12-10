import { describe, expect, it, vi } from "vitest";
import { NodeService } from "../../src/adapters/node-service";
import { ExplorerAdapter } from "../../src/adapters/explorer-adapter";
import { FolderNodeGraphView } from "../../src/ui/node-graph-view";
import type { NodeGraphIndexRecord } from "../../src/core/node-graph-index-snapshot";
import { FolderNodeContentsView } from "../../src/ui/contents-view";
import { formatError, setLanguage, t } from "../../src/ui/i18n";
import { DEFAULT_SETTINGS } from "../../src/shared/settings";
import { FakeObsidian } from "../helpers/fake-obsidian";

function dragEvent(type: string, clientY = -1): DragEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: -1, clientY });
  Object.defineProperty(event, "dataTransfer", { value: { setData: vi.fn(), effectAllowed: "all", dropEffect: "none" } });
  return event as DragEvent;
}
const visual = { resolve: () => ({ kind: "fallback", value: "folder", accent: null, inheritedFrom: null }) as const };
const labels = () => ({ createNode: "Create", incompleteNode: "Incomplete", missingNodeFolder: "Missing folder", missingNodeNote: "Missing note", node: "Node", nodeConflict: "Conflict", root: "Root", unmanaged: "Unmanaged" });
function addNode(fake: FakeObsidian, path: string, tokens: string[] = []) {
  const folder = fake.addFolder(path);
  const source = tokens.length === 0 ? "" : `---\nfolder-nodes:\n${tokens.map((token) => `  - ${token}`).join("\n")}\n---\n`;
  fake.addFile(`${path}/${folder.name}.md`, source, tokens.length ? { "folder-nodes": tokens } : {});
  return folder;
}
function makeView(fake: FakeObsidian, nodes: NodeService, reportError = vi.fn()) {
  fake.app.fileManager.generateMarkdownLink = vi.fn((file) => `[[${file.path}]]`);
  const actions = { createChild: vi.fn(), createMissingNote: vi.fn(), editVisual: vi.fn(), entryMenu: vi.fn(), homepageEnabled: () => false, nodeMenu: vi.fn(), openHomepage: vi.fn(), problemMenu: vi.fn(), refresh: vi.fn(), reportError };
  return new FolderNodeContentsView({ app: fake.app } as never, nodes, visual, { isReferenced: () => false } as never, actions, true);
}

async function manualSiblings(metadataUpdates: "immediate" | "deferred" = "immediate") {
  const fake = new FakeObsidian("Vault", { metadataUpdates });
  fake.addFile("Vault.md", "---\nfolder-nodes:\n  - order=manual\n---\n", { "folder-nodes": ["order=manual"] });
  for (const [index, path] of ["A", "B", "C", "D"].entries()) addNode(fake, path, [`rank=${(index + 1) * 1024}`]);
  const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
  const view = makeView(fake, nodes);
  await view.onOpen();
  const handle = (path: string) => view.contentEl.querySelector<HTMLElement>(`[data-node-path='${path}'] .folder-nodes-node-drag-handle`)!;
  const card = (path: string) => view.contentEl.querySelector<HTMLElement>(`[data-node-path='${path}'] .folder-nodes-node-card`)!;
  return { fake, nodes, view, handle, card, place: vi.spyOn(nodes, "placeNode") };
}

describe("Placement and identity integration", () => {
  it("accepts entry into a new child of the same card when the mouse is released before another dragover", async () => {
    const { nodes, view, handle, card, place } = await manualSiblings();
    try {
      handle("C").dispatchEvent(dragEvent("dragstart"));
      card("A").querySelector(".folder-nodes-node-visual")!.dispatchEvent(dragEvent("dragover"));
      const enter = dragEvent("dragenter");
      card("A").dispatchEvent(enter);
      expect(enter.defaultPrevented).toBe(true);
      expect(enter.dataTransfer?.dropEffect).toBe("move");
      expect(place).not.toHaveBeenCalled();
      card("A").dispatchEvent(dragEvent("drop"));
      await vi.waitFor(() => expect(nodes.children("").map((entry) => entry.childPath)).toEqual(["C", "A", "B", "D"]));
      expect(place).toHaveBeenCalledOnce();
    } finally { await view.onClose(); }
  });

  it.each([
    { replaced: "A", end: "before", accepted: false },
    { replaced: "B", end: "before", accepted: false },
    { replaced: "B", end: "after", accepted: false },
    { replaced: "A", end: "after", accepted: true },
  ])("checks the rendered card and current gap after replacing $replaced, ending $end B", async ({ replaced, end, accepted }) => {
    const { fake, nodes, view, handle, card, place } = await manualSiblings();
    try {
      handle("D").dispatchEvent(dragEvent("dragstart"));
      card("B").dispatchEvent(dragEvent("dragover"));
      await fake.app.fileManager.trashFile(fake.requireFolder(replaced));
      addNode(fake, replaced, [replaced === "A" ? "rank=1024" : "rank=2048"]);
      const y = end === "before" ? -1 : 1;
      const enter = dragEvent("dragenter", y);
      card("B").dispatchEvent(enter);
      expect(enter.dataTransfer?.dropEffect).toBe(accepted ? "move" : "none");
      card("B").dispatchEvent(dragEvent("drop", y));
      expect(place).toHaveBeenCalledTimes(accepted ? 1 : 0);
      await vi.waitFor(() => expect(nodes.children("").map((entry) => entry.childPath)).toEqual(
        accepted ? ["A", "B", "D", "C"] : ["A", "B", "C", "D"]));
    } finally { await view.onClose(); }
  });

  it("clears an accepted sibling gap when the view receives Escape", async () => {
    const { view, handle, card, place } = await manualSiblings();
    try {
      handle("C").dispatchEvent(dragEvent("dragstart"));
      card("A").dispatchEvent(dragEvent("dragenter"));
      view.containerEl.ownerDocument.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      card("A").dispatchEvent(dragEvent("drop"));
      expect(place).not.toHaveBeenCalled();
    } finally { await view.onClose(); }
  });

  it("rejects dragging a sibling onto itself with localized feedback", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "", { "folder-nodes": ["order=manual"] });
    addNode(fake, "A", ["rank=1024"]);
    addNode(fake, "B", ["rank=2048"]);
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const reportError = vi.fn();
    const view = makeView(fake, nodes, reportError);
    setLanguage("zh-CN");
    await view.onOpen();
    try {
      const source = view.contentEl.querySelector<HTMLElement>("[data-node-path='A'] .folder-nodes-node-drag-handle")!;
      const target = view.contentEl.querySelector<HTMLElement>("[data-node-path='A']")!;
      source.dispatchEvent(dragEvent("dragstart"));
      target.dispatchEvent(dragEvent("dragover"));
      expect(view.contentEl.querySelector(".folder-nodes-placement-feedback")?.textContent)
        .toBe(t("errorInvalidDropTarget"));
      target.dispatchEvent(dragEvent("drop"));
      expect(reportError).toHaveBeenCalledOnce();
      expect(formatError(reportError.mock.calls[0]?.[0])).toBe(t("errorInvalidDropTarget"));
      expect(fake.renames).toHaveLength(0);
    } finally {
      setLanguage("auto");
      await view.onClose();
    }
  });

  it.each(["", "/"])("moves a single file to the original Root with raw path %j", async (rootPath) => {
    const fake = new FakeObsidian();
    fake.root.path = rootPath;
    fake.addFile("Vault.md");
    addNode(fake, "Source");
    const file = fake.addFile("Source/file.txt", "original");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const view = makeView(fake, nodes);
    view.setFolder("Source");
    try {
      view.contentEl.querySelector<HTMLElement>("[data-folder-nodes-focus-key='file:Source/file.txt']")!.dispatchEvent(dragEvent("dragstart"));
      view.contentEl.querySelector<HTMLElement>("[data-folder-nodes-focus-key='breadcrumb:']")!.dispatchEvent(dragEvent("drop"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(file.path).toBe("file.txt");
      expect(fake.requireFile("file.txt")).toBe(file);
      expect(fake.renames).toEqual([{ from: "Source/file.txt", to: "file.txt" }]);
    } finally { await view.onClose(); }
  });
  it.each(["file", "media"])("moves the original single %s item into a bound target", async (kind) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    addNode(fake, "Target");
    const file = fake.addFile(kind === "file" ? "file.txt" : "video.mp4", "original");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const view = makeView(fake, nodes);
    await view.onOpen();
    try {
      const source = view.contentEl.querySelector<HTMLElement>(`[data-folder-nodes-focus-key='${kind === "file" ? "file" : "media"}:${file.path}']`)!;
      const target = view.contentEl.querySelector<HTMLElement>("[data-node-path='Target'] .folder-nodes-node-card")!;
      source.dispatchEvent(dragEvent("dragstart"));
      target.dispatchEvent(dragEvent("dragover"));
      target.dispatchEvent(dragEvent("drop"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(file.path).toBe(`Target/${kind === "file" ? "file.txt" : "video.mp4"}`);
      expect(fake.requireFile(file.path)).toBe(file);
      expect(fake.renames).toHaveLength(1);
    } finally { await view.onClose(); }
  });

  it.each(["rename-replace", "delete-replace", "target-replace", "target-rename"])("refuses stale Contents content drag: %s", async (change) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const target = addNode(fake, "Target");
    const file = fake.addFile("file.txt", "original");
    const errors = vi.fn();
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const move = vi.spyOn(nodes, "moveFile");
    const view = makeView(fake, nodes, errors);
    await view.onOpen();
    try {
      const source = view.contentEl.querySelector<HTMLElement>("[data-folder-nodes-focus-key='file:file.txt']")!;
      const destination = view.contentEl.querySelector<HTMLElement>("[data-node-path='Target'] .folder-nodes-node-card")!;
      source.dispatchEvent(dragEvent("dragstart"));
      destination.dispatchEvent(dragEvent("dragover"));
      if (change === "rename-replace") { await fake.rename(file, "renamed.txt"); fake.addFile("file.txt", "replacement"); }
      if (change === "delete-replace") { fake.remove("file.txt"); fake.addFile("file.txt", "replacement"); }
      if (change === "target-replace") { fake.remove("Target"); addNode(fake, "Target"); }
      if (change === "target-rename") await fake.rename(target, "RenamedTarget");
      const count = fake.renames.length;
      destination.dispatchEvent(dragEvent("drop"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(move).not.toHaveBeenCalled();
      expect(errors).toHaveBeenCalledOnce();
      expect(fake.renames).toHaveLength(count);
      expect(destination.classList.contains("folder-nodes-content-drop-into")).toBe(false);
    } finally { await view.onClose(); }
  });

  it.each(["Escape", "dragend", "close"])("clears content drag ownership on %s", async (cancel) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    addNode(fake, "Target");
    fake.addFile("file.txt");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const view = makeView(fake, nodes);
    await view.onOpen();
    try {
      const source = view.contentEl.querySelector<HTMLElement>("[data-folder-nodes-focus-key='file:file.txt']")!;
      const target = view.contentEl.querySelector<HTMLElement>("[data-node-path='Target'] .folder-nodes-node-card")!;
      source.dispatchEvent(dragEvent("dragstart"));
      target.dispatchEvent(dragEvent("dragover"));
      if (cancel === "Escape") view.containerEl.ownerDocument.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      if (cancel === "dragend") source.dispatchEvent(dragEvent("dragend"));
      if (cancel === "close") await view.onClose();
      target.dispatchEvent(dragEvent("drop"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fake.renames).toEqual([]);
      expect(source.classList.contains("folder-nodes-is-dragging")).toBe(false);
      expect(target.classList.contains("folder-nodes-content-drop-into")).toBe(false);
    } finally { await view.onClose(); }
  });
  it("keeps other panes' selections when Escape closes the active Contents selection", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFile("item.txt");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const left = makeView(fake, nodes);
    const right = makeView(fake, nodes);
    const editor = document.body.createEl("textarea");
    const selected = (view: FolderNodeContentsView) => view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='file:item.txt']")!;
    const escape = (target: HTMLElement) => target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    try {
      for (const view of [left, right]) {
        document.body.append(view.containerEl);
        await view.onOpen();
        view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='header:selection']")!.click();
        selected(view).click();
      }
      escape(editor);
      expect(selected(left).getAttribute("aria-pressed")).toBe("true");
      expect(selected(right).getAttribute("aria-pressed")).toBe("true");
      escape(selected(left));
      expect(selected(left).hasAttribute("aria-pressed")).toBe(false);
      expect(selected(right).getAttribute("aria-pressed")).toBe("true");
    } finally {
      editor.remove();
      for (const view of [left, right]) {
        await view.onClose();
        view.unload();
        view.containerEl.remove();
      }
    }
  });

  it("keeps a multi-selection drag as link copy without moving any item", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    addNode(fake, "Target");
    fake.addFile("first.txt");
    fake.addFile("second.txt");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const view = makeView(fake, nodes);
    await view.onOpen();
    try {
      view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='header:selection']")!.click();
      for (const path of ["first.txt", "second.txt"]) {
        view.contentEl.querySelector<HTMLButtonElement>(`[data-folder-nodes-focus-key='file:${path}']`)!.click();
      }
      const source = view.contentEl.querySelector<HTMLElement>("[data-folder-nodes-focus-key='file:first.txt']")!;
      const start = dragEvent("dragstart");
      source.dispatchEvent(start);
      expect((start as unknown as DragEvent).dataTransfer?.effectAllowed).toBe("copy");
      const target = view.contentEl.querySelector<HTMLElement>("[data-node-path='Target'] .folder-nodes-node-card")!;
      target.dispatchEvent(dragEvent("drop"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fake.renames).toEqual([]);
    } finally { await view.onClose(); }
  });
  it("keeps the same-named Markdown visible inside an unmanaged folder", () => {
    const fake = new FakeObsidian();
    addNode(fake, "Unmanaged");
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.ignoredFolders.push("Unmanaged");
    const nodes = new NodeService(fake.app, () => settings);
    const root = document.createElement("div");
    const tree = root.createDiv({ cls: "nav-files-container" });
    const file = tree.createDiv({ cls: "nav-file-title", attr: { "data-path": "Unmanaged/Unmanaged.md" } });
    file.createSpan({ cls: "nav-file-title-content", text: "Unmanaged" });
    document.body.append(root);
    Object.assign(fake.app.workspace, { getActiveFile: () => null, getLeavesOfType: (type: string) => type === "file-explorer" ? [{ view: { containerEl: root } }] : [] });
    const adapter = new ExplorerAdapter(fake.app, nodes, visual as never, () => settings, labels, () => {}, () => {}, () => {}, () => {});
    try {
      adapter.start();
      expect(nodes.fileIdentity(fake.requireFile("Unmanaged/Unmanaged.md"))).toBe("ordinary");
      expect(file.classList.contains("folder-nodes-canonical-note")).toBe(false);
    } finally { adapter.stop(); root.remove(); }
  });

  it("rejects Contents insertion immediately after a hidden sibling", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "---\nfolder-nodes:\n  - order=manual\n---\n", { "folder-nodes": ["order=manual"] });
    addNode(fake, "A", ["rank=1024"]);
    addNode(fake, "Hidden", ["rank=2048", "hidden=true"]);
    addNode(fake, "B", ["rank=3072"]);
    addNode(fake, "C", ["rank=4096"]);
    let reveal = false;
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS), () => reveal);
    const place = vi.spyOn(nodes, "placeNode");
    const view = makeView(fake, nodes);
    await view.onOpen();
    try {
      const b = view.contentEl.querySelector<HTMLElement>("[data-node-path='B']")!;
      expect(view.contentEl.querySelector("[data-node-path='Hidden']")).toBeNull();
      view.contentEl.querySelector<HTMLElement>("[data-node-path='C'] .folder-nodes-node-drag-handle")!.dispatchEvent(dragEvent("dragstart"));
      const enter = dragEvent("dragenter");
      b.dispatchEvent(enter);
      expect(enter.dataTransfer?.dropEffect).toBe("none");
      b.dispatchEvent(dragEvent("dragover"));
      expect(view.contentEl.querySelector(".folder-nodes-placement-feedback")?.textContent).toContain("hidden nodes");
      b.dispatchEvent(dragEvent("drop"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(place).not.toHaveBeenCalled();
      reveal = true;
      view.refresh();
      const revealedB = view.contentEl.querySelector<HTMLElement>("[data-node-path='B']")!;
      view.contentEl.querySelector<HTMLElement>("[data-node-path='C'] .folder-nodes-node-drag-handle")!.dispatchEvent(dragEvent("dragstart"));
      revealedB.dispatchEvent(dragEvent("dragover"));
      revealedB.dispatchEvent(dragEvent("drop"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(place).toHaveBeenCalledOnce();
      expect(nodes.children("").map((entry) => entry.childPath)).toEqual(["A", "Hidden", "C", "B"]);
    } finally { await view.onClose(); }
  });

  it("blocks a known destination collision during placement preview", () => {
    const fake = new FakeObsidian();
    const source = addNode(fake, "Source");
    addNode(fake, "Target");
    addNode(fake, "Target/Source");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    expect(nodes.previewPlacement(source.path, { kind: "move-into", parentPath: "Target" }).kind).toBe("blocked");
  });

  it("uses one Explorer gap and anchors the final gap after the expanded subtree", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "---\nfolder-nodes:\n  - order=manual\n---\n");
    for (const [index, path] of ["C", "A", "B"].entries()) addNode(fake, path, [`rank=${(index + 1) * 1024}`]);
    addNode(fake, "B/Child");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const root = document.createElement("div");
    const tree = root.createDiv({ cls: "nav-files-container" });
    const titles = new Map<string, HTMLElement>();
    for (const path of ["A", "B", "C"]) {
      const row = tree.createDiv({ cls: "nav-folder" });
      const title = row.createDiv({ cls: "nav-folder-title", attr: { "data-path": path } });
      title.createSpan({ cls: "nav-folder-title-content", text: path });
      vi.spyOn(title, "getBoundingClientRect").mockReturnValue({ top: 0, height: 40 } as DOMRect);
      titles.set(path, title);
      if (path === "B") row.createDiv({ cls: "nav-folder-children", text: "Visible descendant" });
    }
    document.body.append(root);
    Object.assign(fake.app.workspace, { getActiveFile: () => null, getLeavesOfType: (type: string) => type === "file-explorer" ? [{ view: { containerEl: root } }] : [] });
    const errors = vi.fn();
    const adapter = new ExplorerAdapter(fake.app, nodes, visual as never, () => structuredClone(DEFAULT_SETTINGS), labels, () => {}, () => {}, () => {}, errors);
    const hover = (path: string, y: number) => {
      const event = dragEvent("dragover");
      Object.defineProperty(event, "clientY", { value: y });
      titles.get(path)!.dispatchEvent(event);
    };
    try {
      adapter.start();
      titles.get("C")!.dispatchEvent(dragEvent("dragstart"));
      hover("A", 39);
      expect(titles.get("B")!.classList.contains("folder-nodes-drop-before")).toBe(true);
      hover("B", 1);
      expect(tree.querySelectorAll(".folder-nodes-drop-before")).toHaveLength(1);
      hover("B", 39);
      expect(titles.get("B")!.parentElement!.classList.contains("folder-nodes-drop-after")).toBe(true);
      expect(titles.get("B")!.classList.contains("folder-nodes-drop-after")).toBe(false);
      titles.get("B")!.dispatchEvent(dragEvent("drop", 39));
      await vi.waitFor(() => expect(nodes.children("").map(({ childPath }) => childPath)).toEqual(["A", "B", "C"]));
      titles.get("C")!.dispatchEvent(dragEvent("dragstart"));
      hover("B", 1);
      fake.remove("B");
      addNode(fake, "B", ["rank=2048"]);
      titles.get("B")!.dispatchEvent(dragEvent("drop", 1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(errors).toHaveBeenCalledOnce();
      expect(fake.renames).toEqual([]);
    } finally { adapter.stop(); root.remove(); }
  });

  it("keeps the Explorer hover bound to the original folder after a same-path replacement", async () => {
    const fake = new FakeObsidian();
    const source = addNode(fake, "Source");
    addNode(fake, "Target");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const root = document.createElement("div");
    const tree = root.createDiv({ cls: "nav-files-container" });
    const addTitle = (path: string) => {
      const title = tree.createDiv({ cls: "nav-folder" }).createDiv({ cls: "nav-folder-title", attr: { "data-path": path } });
      title.createSpan({ cls: "nav-folder-title-content", text: path });
      vi.spyOn(title, "getBoundingClientRect").mockReturnValue({ top: 0, height: 40 } as DOMRect);
      return title;
    };
    const sourceTitle = addTitle("Source");
    const targetTitle = addTitle("Target");
    document.body.append(root);
    Object.assign(fake.app.workspace, { getActiveFile: () => null, getLeavesOfType: (type: string) => type === "file-explorer" ? [{ view: { containerEl: root } }] : [] });
    const errors = vi.fn();
    const adapter = new ExplorerAdapter(fake.app, nodes, visual as never, () => structuredClone(DEFAULT_SETTINGS), labels, () => {}, () => {}, () => {}, errors);
    try {
      adapter.start();
      sourceTitle.dispatchEvent(dragEvent("dragstart"));
      const preview = dragEvent("dragover", 20);
      targetTitle.dispatchEvent(preview);
      expect(preview.dataTransfer?.dropEffect).toBe("move");

      fake.remove("Target");
      addNode(fake, "Target");
      const repeated = dragEvent("dragover", 20);
      targetTitle.dispatchEvent(repeated);
      targetTitle.dispatchEvent(dragEvent("drop", 20));

      expect(repeated.dataTransfer?.dropEffect).toBe("none");
      expect(errors).toHaveBeenCalledOnce();
      expect(fake.requireFolder("Source")).toBe(source);
      expect(fake.renames).toEqual([]);
    } finally { adapter.stop(); root.remove(); }
  });

  it.each(["replaced", "hidden", "hidden before metadata refresh"])("rejects a Contents reorder if a gap anchor is %s while the drop is queued", async (change) => {
    const deferred = change === "hidden before metadata refresh";
    const hidesAnchor = change !== "replaced";
    const { fake, nodes, view, handle, card, place } = await manualSiblings(deferred ? "deferred" : "immediate");
    const blocker = fake.addFile("Before.txt", "unrelated");
    const renameFile = fake.app.fileManager.renameFile;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const rename = vi.spyOn(fake.app.fileManager, "renameFile").mockImplementation(async (file, path) => {
      if (file === blocker) await gate;
      return renameFile(file, path);
    });
    const preceding = nodes.renameFile(blocker, "After.txt");
    try {
      await vi.waitFor(() => expect(rename).toHaveBeenCalledWith(blocker, "After.txt"));
      const hide = hidesAnchor ? nodes.setNodeHidden(fake.requireFolder("A"), true) : undefined;
      handle("D").dispatchEvent(dragEvent("dragstart"));
      card("B").dispatchEvent(dragEvent("dragover"));
      card("B").dispatchEvent(dragEvent("drop"));
      expect(place).toHaveBeenCalledOnce();

      if (change === "replaced") {
        fake.remove("A");
        addNode(fake, "A", ["rank=1024"]);
      }
      const unaffectedNotes = () => [...fake.contents].filter(([path]) => path.endsWith(".md") && path !== "A/A.md");
      const originalNotes = unaffectedNotes();
      release();
      await hide;
      if (deferred) expect(nodes.isNodeVisible("A")).toBe(true);
      await expect(place.mock.results[0]!.value).rejects.toThrow("insertion position is stale");
      expect(nodes.children("").map((entry) => entry.childPath)).toEqual(["A", "B", "C", "D"]);
      expect(unaffectedNotes()).toEqual(originalNotes);
      const anchorSource = fake.contents.get("A/A.md");
      expect(anchorSource).toContain("rank=1024");
      expect(anchorSource?.includes("hidden=true")).toBe(hidesAnchor);
      expect(fake.contents.get("After.txt")).toBe("unrelated");
    } finally {
      release();
      await preceding;
      await view.onClose();
    }
  });

  it("preserves focus on the Nodes section disclosure during same-node refresh", async () => {
    const fake = new FakeObsidian();
    addNode(fake, "A");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const view = makeView(fake, nodes);
    document.body.append(view.containerEl);
    await view.onOpen();
    try {
      const summary = view.contentEl.querySelector<HTMLElement>("summary")!;
      summary.tabIndex = 0;
      summary.focus();
      expect(document.activeElement).toBe(summary);
      view.refresh();
      expect(document.activeElement).toBe(view.contentEl.querySelector("summary"));
    } finally { await view.onClose(); view.containerEl.remove(); }
  });

  it("does not offer to create a missing note when the current node has conflicting notes", async () => {
    const fake = new FakeObsidian();
    addNode(fake, "A");
    fake.addFile("A/a.md");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const view = makeView(fake, nodes);
    try {
      view.setFolder("A");
      expect(nodes.folderIdentity("A")).toBe("conflict");
      expect(view.contentEl.querySelector(".folder-nodes-current-title .is-conflict")).not.toBeNull();
      expect(view.contentEl.querySelector("[aria-label='Create missing Node Note']")).toBeNull();
    } finally { await view.onClose(); }
  });

  it("names the current node actions after the Vault at its root and the folder below it", async () => {
    const fake = new FakeObsidian("Field Notes");
    fake.addFile("Field Notes.md");
    const child = addNode(fake, "Projects");
    const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
    const view = makeView(fake, nodes);
    try {
      await view.onOpen();
      for (const [folder, name] of [[fake.app.vault.getRoot(), fake.app.vault.getName()], [child, child.name]] as const) {
        view.setFolder(folder.path);
        expect(view.contentEl.querySelector(".folder-nodes-current-title")?.textContent).toBe(name);
        const menu = view.contentEl.querySelector("button[data-folder-nodes-focus-key='header:menu']");
        expect(menu?.getAttribute("aria-label")).toBe(t("moreActions", { name }));
      }
    } finally { await view.onClose(); }
  });
});

describe("Node Graph rearrangement", () => {
  const modalButton = (text: string) => [...document.body.querySelectorAll("button")].find((button) => button.textContent === text)!;

  async function graphPlacement(revealHidden = () => false) {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "---\nfolder-nodes:\n  - order=manual\n---\n", { "folder-nodes": ["order=manual"] });
    addNode(fake, "A", ["rank=1024", "order=manual"]);
    addNode(fake, "A/X", ["rank=1024"]);
    addNode(fake, "A/Y", ["rank=2048"]);
    addNode(fake, "A/Z", ["rank=3072"]);
    const b = addNode(fake, "B", ["rank=2048"]);
    const settings = structuredClone(DEFAULT_SETTINGS);
    const nodes = new NodeService(fake.app, () => settings, revealHidden);
    const entry = (path: string, label: string, parentPath: string | null, notePath: string): NodeGraphIndexRecord =>
      ({ path, label, parentPath, notePath, visual: visual.resolve() });
    const records = [
      entry("", "Vault", null, "Vault.md"), entry("A", "A", "", "A/A.md"),
      entry("B", "B", "", "B/B.md"),
      entry("A/X", "X", "A", "A/X/X.md"), entry("A/Y", "Y", "A", "A/Y/Y.md"), entry("A/Z", "Z", "A", "A/Z/Z.md"),
    ];
    const view = new FolderNodeGraphView({ app: fake.app } as never, nodes, {
      getSettings: () => settings.nodeGraph,
      getIndexSnapshot: () => ({ records: new Map(records.map((record) => [record.path, record])), links: new Map(), revision: 1 }),
      placement: nodes,
    });
    await view.onOpen();
    view.contentEl.querySelector<HTMLButtonElement>('[data-node-path="A"] .folder-nodes-node-graph-node-expand-handle')!.click();
    const mode = view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-rearrange")!;
    const card = (path: string) => view.contentEl.querySelector<HTMLElement>(`[data-node-path="${path}"]`)!;
    const handle = (path: string) => card(path).querySelector<HTMLButtonElement>(".folder-nodes-node-graph-node-body")!;
    const previewDrop = (targetPath: string, y: number) => {
      const target = card(targetPath);
      target.getBoundingClientRect = () => ({ top: 0, height: 100 } as DOMRect);
      const preview = dragEvent("dragover", y);
      target.dispatchEvent(preview);
      return preview.dataTransfer?.dropEffect;
    };
    const drop = (sourcePath: string, targetPath: string, y: number) => {
      handle(sourcePath).dispatchEvent(dragEvent("dragstart"));
      const effect = previewDrop(targetPath, y);
      card(targetPath).dispatchEvent(dragEvent("drop", y));
      return effect;
    };
    return { view, nodes, fake, settings, b, mode, handle, card, drop, previewDrop };
  }

  it("keeps default browsing write-free, blocks reparenting and allows manual sibling sorting", async () => {
    const g = await graphPlacement();
    try {
      expect(g.handle("A").hasAttribute("draggable")).toBe(false);
      expect(g.drop("B", "A", 15)).toBe("none");
      expect(g.nodes.children("").map(({ childPath }) => childPath)).toEqual(["A", "B"]);
      g.mode.click();
      expect(g.mode.getAttribute("aria-pressed")).toBe("true");
      expect(g.mode.textContent).toBe("Finish rearranging");
      expect(g.drop("B", "A", 50)).toBe("none");
      expect(g.fake.renames).toEqual([]);
      expect(g.drop("B", "A", 15)).toBe("move");
      await vi.waitFor(() => expect(g.nodes.children("").map(({ childPath }) => childPath)).toEqual(["B", "A"]));
      expect(g.fake.renames).toEqual([]);
    } finally { await g.view.onClose(); }
  });

  it("previews a new parent, cancels without writing, and moves the complete folder only after confirmation", async () => {
    const g = await graphPlacement();
    try {
      g.mode.click();
      g.settings.nodeGraph.allowNodeReparenting = true;
      expect(g.drop("B", "A", 50)).toBe("move");
      expect(document.body.textContent).toContain("Move B to A/B?");
      expect(g.fake.renames).toEqual([]);
      modalButton("Cancel").click();
      expect(g.fake.renames).toEqual([]);
      expect(g.drop("B", "A", 50)).toBe("move");
      modalButton("Confirm").click();
      await vi.waitFor(() => expect(g.fake.files.get("A/B")).toBe(g.b));
      expect(g.fake.contents.has("A/B/B.md")).toBe(true);
      expect(g.fake.renames).toEqual([{ from: "B", to: "A/B" }]);
    } finally { await g.view.onClose(); }
  });

  it("shows the exact validated gap, includes it in the confirmation and clears it on exit", async () => {
    const g = await graphPlacement();
    try {
      const status = () => g.view.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-placement-status");
      expect(status()).toBeNull();
      g.settings.nodeGraph.allowNodeReparenting = true;
      g.mode.click();
      expect(status()?.textContent).toBe(t("nodeGraphRearrangeWithMoveHint"));
      g.handle("B").dispatchEvent(dragEvent("dragstart"));
      expect(g.previewDrop("A/X", 85)).toBe("move");
      expect(status()?.textContent).toBe("Insert before A/Y.");
      expect(g.card("A/Y").classList.contains("folder-nodes-drop-before")).toBe(true);
      g.card("A/X").dispatchEvent(dragEvent("drop", 85));
      expect(document.body.textContent).toContain("Move B to A/B? Insert before A/Y.");
      expect(g.fake.renames).toEqual([]);
      expect(status()?.textContent).toBe(t("nodeGraphRearrangeWithMoveHint"));
      modalButton("Cancel").click();
      const dimension = [...g.view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-node-graph-switch-button")]
        .find((button) => button.textContent === "3D")!;
      dimension.click();
      expect(status()).toBeNull();
    } finally { await g.view.onClose(); }
  });

  it("confirms a move back into the host Vault root", async () => {
    const g = await graphPlacement();
    try {
      g.mode.click();
      g.settings.nodeGraph.allowNodeReparenting = true;
      expect(g.drop("A/X", "", 50)).toBe("move");
      const confirm = modalButton("Confirm");
      confirm.click();
      await vi.waitFor(() => expect(g.fake.renames).toEqual([{ from: "A/X", to: "X" }]));
    } finally { await g.view.onClose(); }
  });

  it.each(["A/X", "A/Y", "B", "A"])("rejects confirmation after %s is hidden", async (path) => {
    const g = await graphPlacement();
    try {
      g.mode.click();
      g.settings.nodeGraph.allowNodeReparenting = true;
      expect(g.drop("B", "A/Y", 15)).toBe("move");
      await g.nodes.setNodeHidden(g.fake.requireFolder(path), true);
      const before = new Map(g.fake.contents);
      const confirm = modalButton("Confirm");
      confirm.click();
      await vi.waitFor(() => expect(confirm.disabled).toBe(false));
      expect(g.fake.contents).toEqual(before);
      expect(g.fake.renames).toEqual([]);
    } finally { await g.view.onClose(); }
  });

  it("rechecks a confirmed gap after an earlier operation hides a neighbor", async () => {
    const g = await graphPlacement();
    try {
      g.mode.click();
      g.settings.nodeGraph.allowNodeReparenting = true;
      expect(g.drop("B", "A/Y", 15)).toBe("move");
      const original = g.fake.contents.get("B/B.md");
      const place = vi.spyOn(g.nodes, "placeNode");
      const hide = g.nodes.setNodeHidden(g.fake.requireFolder("A/X"), true);
      const confirm = modalButton("Confirm");
      confirm.click();
      expect(place).toHaveBeenCalledOnce();
      await hide;
      await vi.waitFor(() => expect(confirm.disabled).toBe(false));
      expect(g.fake.contents.get("B/B.md")).toBe(original);
      expect(g.fake.renames).toEqual([]);
    } finally { await g.view.onClose(); }
  });

  it.each(["B", "A/Z"])("rolls back %s after a neighboring anchor disappears during the rank write", async (path) => {
    let revealHidden = true;
    const g = await graphPlacement(() => revealHidden);
    try {
      await g.nodes.setNodeHidden(g.fake.requireFolder("A/X"), true);
      const before = new Map(g.fake.contents);
      const sourceNote = g.nodes.getCanonicalFile(path)!;
      const place = vi.spyOn(g.nodes, "placeNode");
      g.fake.app.vault.on("modify", (file) => {
        if (file === sourceNote) revealHidden = false;
      });
      g.mode.click();
      g.settings.nodeGraph.allowNodeReparenting = true;
      expect(g.drop(path, "A/Y", 15)).toBe("move");
      if (path === "B") {
        const confirm = modalButton("Confirm");
        confirm.click();
      }
      expect(place).toHaveBeenCalledOnce();
      await expect(place.mock.results[0]!.value).rejects.toThrow("insertion position is stale");
      expect(revealHidden).toBe(false);
      expect(g.fake.contents).toEqual(before);
      expect(g.fake.renames).toEqual([]);
    } finally { await g.view.onClose(); }
  });

  it("rejects an object replaced at the previewed destination path", async () => {
    const g = await graphPlacement();
    try {
      g.mode.click();
      g.settings.nodeGraph.allowNodeReparenting = true;
      expect(g.drop("B", "A", 50)).toBe("move");
      g.fake.remove("A");
      addNode(g.fake, "A");
      const confirm = modalButton("Confirm");
      confirm.click();
      await vi.waitFor(() => expect(confirm.disabled).toBe(false));
      expect(g.fake.renames).toEqual([]);
    } finally { await g.view.onClose(); }
  });

  it("rejects a previously previewed new parent when opt-in is disabled before confirmation", async () => {
    const g = await graphPlacement();
    try {
      g.mode.click();
      g.settings.nodeGraph.allowNodeReparenting = true;
      expect(g.drop("B", "A", 50)).toBe("move");
      g.settings.nodeGraph.allowNodeReparenting = false;
      const confirm = modalButton("Confirm");
      confirm.click();
      await vi.waitFor(() => expect(confirm.disabled).toBe(false));
      expect(g.fake.renames).toEqual([]);
    } finally { await g.view.onClose(); }
  });
});
