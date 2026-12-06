import "../setup/obsidian-dom";
import type { Editor, TFile } from "obsidian";
import { MarkdownView, Menu, Notice } from "../mocks/obsidian";
import { FakeObsidian } from "../helpers/fake-obsidian";
import { NodeService } from "../../src/adapters/node-service";
import { ReferenceIndex } from "../../src/core/reference-index";
import { DEFAULT_SETTINGS } from "../../src/shared/settings";
import { FolderNodeContentsView } from "../../src/ui/contents-view";

let view: FolderNodeContentsView | null = null;
let copied = "";
let inserted = "";
let setEditorMode: (mode: "source" | "preview") => void = () => {};
// Let the browser test deliver a thumbnail failure between native pointer events.
const pendingThumbnails: EventTarget[] = [];
Object.defineProperty(window, "Image", { value: class extends EventTarget {
  src = "";
  constructor() { super(); pendingThumbnails.push(this); }
} });
Object.defineProperty(navigator, "clipboard", {
  configurable: true,
  value: { writeText: (value: string) => { copied = value; return Promise.resolve(); } },
});
Object.assign(window, { albumFixture: {
  async prepare() {
    if (view !== null) { await view.onClose(); view.containerEl.remove(); }
    copied = "";
    inserted = "";
    Notice.messages.length = 0;
    const fake = new FakeObsidian();
    Object.assign(fake.app.vault, { getResourcePath: () => "" });
    Object.assign(fake.app.fileManager, { generateMarkdownLink: (file: TFile) => `[[${file.name}]]` });
    const file = fake.addFile("Vault.md");
    const editor = {
      replaceSelection: (text: string) => { inserted += text; }, getValue: () => inserted,
      listSelections: () => [{ anchor: { line: 0, ch: inserted.length }, head: { line: 0, ch: inserted.length } }],
      posToOffset: (position: { line: number; ch: number }) => position.ch,
    } as unknown as Editor;
    let mode: "source" | "preview" = "source";
    const markdown = Object.assign(new MarkdownView(), { file, editor, getMode: () => mode });
    Object.assign(fake.app.workspace, {
      activeEditor: { file, editor },
      iterateAllLeaves: (visit: (leaf: { view: MarkdownView }) => void) => visit({ view: markdown }),
    });
    setEditorMode = (next) => {
      mode = next;
      Object.assign(fake.app.workspace, { activeEditor: next === "source" ? { file, editor } : null });
    };
    for (const [name, timestamp] of [["image2.png", 20], ["image10.png", 10], ["image3.png", 30]] as const) {
      fake.addFile(name).stat = { ctime: timestamp, mtime: timestamp, size: 1 };
    }
    const service = new NodeService(fake.app, () => DEFAULT_SETTINGS);
    const noop = () => {};
    view = new FolderNodeContentsView({ app: fake.app } as never, service,
      { resolve: () => ({ kind: "fallback", value: "folder", accent: null, inheritedFrom: null }) }, new ReferenceIndex(), {
        homepageEnabled: () => false, refresh: () => view?.refresh(), reportError: (error) => { throw error; },
        createChild: noop, createMissingNote: noop, nodeMenu: noop, entryMenu: noop, problemMenu: noop,
        editVisual: noop, openHomepage: noop,
      });
    view.containerEl.createEl("style", { text: ".clickable-icon > svg { width: 18px; height: 18px; }" });
    document.body.append(view.containerEl);
    await view.onOpen();
  },
  failThumbnails() {
    for (const image of pendingThumbnails.splice(0)) image.dispatchEvent(new Event("error"));
  },
  editorMode(mode: "source" | "preview", refresh = false) {
    setEditorMode(mode);
    if (refresh) view?.refresh();
  },
  sort(index: number) {
    document.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='album:sort']")!.click();
    Menu.lastCreated!.items[index]!.click!();
  },
  state() {
    const cards = [...document.querySelectorAll(".folder-nodes-album-card")];
    return {
      shown: cards.map((card) => card.getAttribute("aria-label")),
      selected: cards.filter((card) => card.getAttribute("aria-pressed") === "true")
        .map((card) => card.getAttribute("aria-label")),
      copied,
      inserted,
      notices: [...Notice.messages],
    };
  },
} });
