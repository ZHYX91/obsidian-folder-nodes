import { type App, type PluginManifest, TFile, type TFolder } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", async (importOriginal) => ({
  ...await importOriginal<Record<string, unknown>>(),
  Plugin: class {
    public constructor(public app: App, public manifest: PluginManifest) {}
  },
}));
vi.mock("../../src/app/settings-tab", () => ({ FolderNodesSettingTab: class {} }));
vi.mock("../../src/ui/styles.css", () => ({ default: ".folder-nodes {}" }));

import FolderNodesPlugin from "../../src/app/plugin";
import { NodeService } from "../../src/adapters/node-service";
import { DEFAULT_SETTINGS } from "../../src/shared/settings";
import { FolderNodeContentsView, type ContentsMenuAnchor } from "../../src/ui/contents-view";
import { setLanguage, t } from "../../src/ui/i18n";
import { FakeObsidian } from "../helpers/fake-obsidian";
import { Menu, Notice } from "../mocks/obsidian";

beforeEach(() => { Notice.messages.length = 0; setLanguage("en"); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren(); });

async function fixture() {
  const fake = new FakeObsidian();
  fake.app.workspace.trigger = vi.fn();
  fake.app.vault.getResourcePath = () => "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  fake.app.fileManager.generateMarkdownLink = (file) => `[[${file.path}]]`;
  const folder = fake.addFolder("A");
  fake.addFile("A/A.md");
  const image = fake.addFile("A/image.png");
  const nodes = new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS));
  const reportError = vi.fn();
  const view = new FolderNodeContentsView({ app: fake.app } as never, nodes,
    { resolve: () => ({ kind: "fallback", value: "folder", accent: null, inheritedFrom: null }) },
    { isReferenced: () => true } as never, {
      homepageEnabled: () => false, refresh: vi.fn(), reportError,
      createChild: vi.fn(), createMissingNote: vi.fn(), nodeMenu: vi.fn(), entryMenu: vi.fn(), problemMenu: vi.fn(),
      editVisual: vi.fn(), openHomepage: vi.fn(),
    }, false);
  document.body.append(view.containerEl);
  await view.onOpen();
  view.setFolder(folder.path);
  const owner = document.implementation.createHTMLDocument("Contents window");
  const writeText = vi.fn(async (_text: string): Promise<void> => {});
  const ownerWindow = { closed: false, navigator: { clipboard: { writeText } } };
  Object.defineProperty(owner, "defaultView", { value: ownerWindow });
  owner.body.append(view.containerEl);
  const mainWrite = vi.fn(async () => { throw new Error("Main window is not focused"); });
  vi.stubGlobal("navigator", { clipboard: { writeText: mainWrite } });
  return { fake, folder, image, nodes, view, owner, ownerWindow, writeText, mainWrite, reportError };
}

describe("Contents clipboard window ownership", () => {
  it.each(["album", "selected"] as const)("copies %s links through the window owning the clicked view", async (route) => {
    const f = await fixture();
    try {
      if (route === "selected") {
        f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='header:selection']")!.click();
        f.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-album-card")!.click();
      }
      f.view.contentEl.querySelector<HTMLButtonElement>(`[data-folder-nodes-focus-key='${route === "album" ? "album:copy" : "selection:copy"}']`)!.click();
      await vi.waitFor(() => expect(f.writeText).toHaveBeenCalledOnce());
      expect(f.writeText.mock.calls[0]![0]).toContain("image.png");
      expect(f.mainWrite).not.toHaveBeenCalled();
      expect(f.reportError).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(Notice.messages.at(-1)).toBe(t(route === "album" ? "albumImageLinksCopied" : "selectedLinksCopied", { count: 1 })));
    } finally { await f.view.onClose(); }
  });

  it.each(["clear", "finish", "close"] as const)("reports the copied selection after %s while the clipboard write is pending", async (ending) => {
    const f = await fixture();
    let complete!: () => void;
    f.writeText.mockImplementationOnce(() => new Promise<void>((resolve) => { complete = resolve; }));
    try {
      f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='header:selection']")!.click();
      f.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-album-card")!.click();
      f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='selection:copy']")!.click();
      await vi.waitFor(() => expect(f.writeText).toHaveBeenCalledOnce());
      expect(f.writeText.mock.calls[0]![0]).toBe("![[A/image.png]]");
      if (ending === "close") await f.view.onClose();
      else f.view.contentEl.querySelector<HTMLButtonElement>(`[data-folder-nodes-focus-key='selection:${ending}']`)!.click();
      if (ending === "clear") expect(f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='selection:copy']")!.disabled).toBe(true);
      complete();
      await vi.waitFor(() => expect(Notice.messages.at(-1)).toBe(t("selectedLinksCopied", { count: 1 })));
      expect(f.writeText).toHaveBeenCalledOnce();
    } finally { await f.view.onClose(); }
  });

  it("reports a rejected pending copy without turning a later selection change into success", async () => {
    const f = await fixture();
    let reject!: (error: Error) => void;
    f.writeText.mockImplementationOnce(() => new Promise<void>((_resolve, fail) => { reject = fail; }));
    try {
      f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='header:selection']")!.click();
      f.view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-album-card")!.click();
      f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='selection:copy']")!.click();
      await vi.waitFor(() => expect(f.writeText).toHaveBeenCalledOnce());
      f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='selection:clear']")!.click();
      const error = new Error("Clipboard permission denied");
      reject(error);
      await vi.waitFor(() => expect(f.reportError).toHaveBeenCalledWith(error));
      expect(Notice.messages).toEqual([]);
      expect(f.writeText).toHaveBeenCalledOnce();
    } finally { await f.view.onClose(); }
  });

  it("counts the links actually copied when an entry disappeared before Contents refreshed", async () => {
    const f = await fixture();
    f.fake.addFile("A/second.png");
    f.view.setFolder(f.folder.path);
    try {
      f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='header:selection']")!.click();
      for (const card of f.view.contentEl.querySelectorAll<HTMLButtonElement>(".folder-nodes-album-card")) card.click();
      f.fake.remove("A/second.png");
      f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='selection:copy']")!.click();
      await vi.waitFor(() => expect(f.writeText).toHaveBeenCalledOnce());
      expect(f.writeText.mock.calls[0]![0]).toBe("![[A/image.png]]");
      await vi.waitFor(() => expect(Notice.messages.at(-1)).toBe(t("selectedLinksCopied", { count: 1 })));
    } finally { await f.view.onClose(); }
  });

  it.each(["closed", "rejected"] as const)("reports %s owner clipboard without falling back to another window", async (failure) => {
    const f = await fixture();
    try {
      if (failure === "closed") f.ownerWindow.closed = true;
      else f.writeText.mockRejectedValueOnce(new Error("Permission denied"));
      f.view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='album:copy']")!.click();
      await vi.waitFor(() => expect(f.reportError).toHaveBeenCalledOnce());
      expect(f.mainWrite).not.toHaveBeenCalled();
      if (failure === "closed") expect(f.writeText).not.toHaveBeenCalled();
      expect(Notice.messages).toEqual([]);
    } finally { await f.view.onClose(); }
  });

  it.each(["button", "mouse"] as const)("keeps the %s file menu's original clipboard window", async (route) => {
    const f = await fixture();
    const plugin = new FolderNodesPlugin(f.fake.app, { id: "folder-nodes" } as PluginManifest);
    Reflect.set(plugin, "service", f.nodes);
    const pending: Promise<unknown>[] = [];
    Reflect.set(plugin, "runAction", (operation: Promise<unknown>) => pending.push(operation));
    try {
      const button = f.owner.createElement("button");
      const anchor = route === "button" ? button : new MouseEvent("contextmenu");
      if (route === "mouse") Object.defineProperty(anchor, "view", { value: { document: f.owner } });
      const menuPlugin = plugin as unknown as { openEntryMenu(anchor: ContentsMenuAnchor, entry: TFile, folder: TFolder): void };
      menuPlugin.openEntryMenu(anchor, f.image, f.folder);
      Menu.lastCreated!.items.find((item) => item.title === t("copyLink"))!.click!();
      await Promise.all(pending);
      expect(f.writeText).toHaveBeenCalledOnce();
      expect(f.writeText.mock.calls[0]![0]).toContain("image.png");
      expect(f.mainWrite).not.toHaveBeenCalled();
      expect(Notice.messages).toEqual([t("copiedLink")]);
    } finally { plugin.onunload(); await f.view.onClose(); }
  });
});
