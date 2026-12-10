import "../setup/obsidian-dom";
import { TFile, TFolder } from "obsidian";
import { Scope } from "../mocks/obsidian";
import { DEFAULT_NODE_GRAPH_SETTINGS } from "../../src/shared/settings";
import { FolderNodeGraphView } from "../../src/ui/node-graph-view";
import type { NodeGraphIndexRecord } from "../../src/core/node-graph-index-snapshot";
import type { InterfaceLanguage } from "../../src/core/types";
import { setLanguage } from "../../src/ui/i18n";

// Only Obsidian's host objects are simulated. The production views, native
// buttons and browser input/default-click pipeline remain real.
let view: FolderNodeGraphView | null = null;
let opens: Array<{ path: string; newLeaf: boolean }> = [];
let clicks: Array<{ trusted: boolean; detail: number; shift: boolean; ctrl: boolean; meta: boolean; alt: boolean }> = [];
let keys: Array<{ trusted: boolean; key: string; handled: boolean }> = [];
let parentCalls = 0;
let target: HTMLElement | null = null;
let secondary: HTMLIFrameElement | null = null;
window.addEventListener("keydown", (event) => {
  const handled = (view?.scope as Scope | null)?.handleKey(event) === false;
  keys.push({ trusted: event.isTrusted, key: event.key, handled });
  if (handled) { event.preventDefault(); event.stopPropagation(); }
}, true);
document.addEventListener("click", (event) => {
  if ((event.target as Element).closest(".folder-nodes-node-graph-node-expand-handle, .folder-nodes-node-graph-focus-overlay-toggle, .folder-nodes-node-graph-node-body")) {
    clicks.push({ trusted: event.isTrusted, detail: event.detail, shift: event.shiftKey,
      ctrl: event.ctrlKey, meta: event.metaKey, alt: event.altKey });
  }
}, true);

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
Object.assign(window, { graphKeyboard: {
  async prepare(kind: string, parent: "handled" | "declined" | "unbound",
    layout?: { language: InterfaceLanguage; width: number; height?: number; secondaryWindow?: boolean; blockedPlacement?: boolean }) {
    await this.close();
    setLanguage(layout?.language ?? "en");
    const records = new Map<string, NodeGraphIndexRecord>([
      ["", null], ["Work", ""], ["Work/A", "Work"], ["Work/A/Deep", "Work/A"],
    ].map(([path, parentPath]) => [path!, { path: path!, label: path || "Vault", parentPath: parentPath ?? null,
      notePath: path ? `${path}/${path.split("/").at(-1)}.md` : null,
      visual: { kind: "fallback", value: "folder", accent: null, inheritedFrom: null } }]));
    if (layout?.blockedPlacement) {
      records.set("Target", { path: "Target", label: "Target", parentPath: "", notePath: "Target/Target.md",
        visual: { kind: "fallback", value: "folder", accent: null, inheritedFrom: null } });
    }
    const folders = new Map<string, TFolder>();
    for (const { path, label, parentPath } of records.values()) {
      folders.set(path, Object.assign(new TFolder(), { path, name: label, parent: parentPath === null ? null : folders.get(parentPath) ?? null }));
    }
    const placement = !layout?.blockedPlacement ? undefined : {
      children: () => [],
      getCanonicalFile: () => new TFile(),
      getFolder: (path: string) => folders.get(path) ?? null,
      isNodeVisible: (path: string) => folders.has(path),
      placeNode: () => Promise.reject(new Error("A blocked placement must not write")),
      previewPlacement: () => ({ kind: "blocked", reason: "A node named Work already exists in Target" } as const),
    };
    const scope = new Scope();
    if (parent !== "unbound") scope.register(null, null, () => { parentCalls++; return parent === "handled" ? false : undefined; });
    const app = { scope, vault: { getName: () => "Vault" }, workspace: { requestSaveLayout: () => {} } };
    const settings = { ...structuredClone(DEFAULT_NODE_GRAPH_SETTINGS), largeGraphThreshold: kind.startsWith("dom") ? 500 : 1,
      allowNodeReparenting: placement !== undefined };
    view = new FolderNodeGraphView({ app } as never, { openFolderNode: async (path, newLeaf) => { opens.push({ path, newLeaf: newLeaf === true }); } },
      { getIndexSnapshot: () => ({ records, links: new Map(), revision: 1 }), getSettings: () => settings,
        onMoveMenu: () => {}, onNodeMenu: () => {}, ...(placement === undefined ? {} : { placement }) });
    const height = `${layout?.height ?? 590}px`;
    view.containerEl.style.cssText = `width:${layout?.width ?? 680}px;height:${height}`;
    view.contentEl.style.height = height;
    let owner = document;
    if (layout?.secondaryWindow) {
      secondary = document.createElement("iframe");
      secondary.style.cssText = "width:760px;height:650px";
      document.body.append(secondary);
      const realm = secondary.contentWindow as Window & typeof globalThis;
      owner = realm.document;
      for (const [primary, foreign] of [[HTMLElement.prototype, realm.HTMLElement.prototype], [SVGElement.prototype, realm.SVGElement.prototype]] as const) {
        for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(primary))) {
          if (!Object.hasOwn(foreign, name) && typeof descriptor.value === "function") Object.defineProperty(foreign, name, descriptor);
        }
      }
      for (const style of document.querySelectorAll("style")) owner.head.append(owner.importNode(style, true));
    }
    owner.body.append(view.containerEl);
    await view.onOpen(); view.setFocus("Work");
    await frame(); await frame();
    const selector = kind === "dom" ? "[data-node-path='Work'] .folder-nodes-node-graph-node-body"
      : kind === "dom-handle" ? "[data-node-path='Work'] .folder-nodes-node-graph-node-expand-handle"
      : kind === "canvas" ? "canvas" : kind === "overlay" ? ".folder-nodes-node-graph-focus-overlay-body"
      : ".folder-nodes-node-graph-focus-overlay-toggle";
    target = view.contentEl.querySelector<HTMLElement>(selector);
    if (target === null) throw new Error(`Missing ${kind} key target`);
    target.focus(); opens = []; clicks = []; keys = []; parentCalls = 0;
    return this.state();
  },
  state() {
    const handle = view?.contentEl.querySelector<HTMLElement>("[data-node-path='Work'] .folder-nodes-node-graph-node-expand-handle, .folder-nodes-node-graph-focus-overlay-toggle");
    const active = view?.contentEl.ownerDocument.activeElement;
    return { opens, clicks, keys, parentCalls, expanded: handle?.getAttribute("aria-expanded"),
      focused: target === active, handleFocused: handle === active,
      foreignTarget: target !== null && target.ownerDocument !== document && !(target instanceof HTMLElement) };
  },
  async close() {
    if (view !== null) { await view.onClose(); view.containerEl.remove(); view = null; }
    secondary?.remove();
    secondary = null;
  },
} });
