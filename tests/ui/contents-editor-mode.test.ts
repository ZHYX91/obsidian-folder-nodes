import { MarkdownView, type Editor } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NodeService } from "../../src/adapters/node-service";
import { DEFAULT_SETTINGS } from "../../src/shared/settings";
import { FolderNodeContentsView } from "../../src/ui/contents-view";
import { setLanguage, t } from "../../src/ui/i18n";
import { FakeObsidian } from "../helpers/fake-obsidian";
import { Notice } from "../mocks/obsidian";

afterEach(() => { document.body.replaceChildren(); setLanguage("auto"); Notice.messages.length = 0; });

describe("Contents insertion editor mode", () => {
  it.each(["insert", "links"])("keeps selected content when %s is invoked after its target enters Reading view", async (action) => {
    setLanguage("en");
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Images");
    fake.addFile("Images/Images.md");
    const image = fake.addFile("Images/photo.png");
    const file = fake.addFile("Draft.md", "Saved text");
    let buffer = "Unsaved text";
    const replaceSelection = vi.fn((text: string) => { buffer += text; });
    const editor = {
      replaceSelection, getValue: () => buffer,
      listSelections: () => [{ anchor: { line: 0, ch: buffer.length }, head: { line: 0, ch: buffer.length } }],
      posToOffset: (position: { line: number; ch: number }) => position.ch,
    } as unknown as Editor;
    let mode: "source" | "preview" = "source";
    const markdown = Object.assign(new MarkdownView({} as never), { file, editor, getMode: () => mode });
    Object.assign(fake.app.workspace, {
      activeEditor: { file, editor },
      iterateAllLeaves: (visit: (leaf: { view: MarkdownView }) => void) => visit({ view: markdown }),
    });
    fake.app.vault.getResourcePath = () => "";
    fake.app.fileManager.generateMarkdownLink = (target) => `[[${target.path}]]`;
    const noop = () => {};
    const view = new FolderNodeContentsView({ app: fake.app } as never,
      new NodeService(fake.app, () => structuredClone(DEFAULT_SETTINGS)),
      { resolve: () => ({ kind: "fallback", value: "folder", accent: null, inheritedFrom: null }) },
      { isReferenced: () => true } as never, {
        homepageEnabled: () => false, refresh: noop, reportError: (error) => { throw error; },
        createChild: noop, createMissingNote: noop, nodeMenu: noop, entryMenu: noop,
        problemMenu: noop, editVisual: noop, openHomepage: noop,
      }, false);
    document.body.append(view.containerEl);
    try {
      view.setFolder(folder.path);
      view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='header:selection']")!.click();
      view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-album-card")!.click();
      const button = () => view.contentEl.querySelector<HTMLButtonElement>(`[data-folder-nodes-focus-key='selection:${action}']`)!;
      expect(button().disabled).toBe(false);

      // Reading mode retains the MarkdownView and its editor object, but it no longer
      // presents that editor as an editable target. The old sidebar button can still exist.
      mode = "preview";
      Object.assign(fake.app.workspace, { activeEditor: null });
      button().click();
      expect(replaceSelection).not.toHaveBeenCalled();
      expect(buffer).toBe("Unsaved text");
      expect(fake.contents.get(file.path)).toBe("Saved text");
      expect(Notice.messages.at(-1)).toBe(t("noActiveEditor"));
      expect(view.contentEl.querySelector(".folder-nodes-album-card")?.getAttribute("aria-pressed")).toBe("true");
      view.refresh();
      expect(button().disabled).toBe(true);

      mode = "source";
      Object.assign(fake.app.workspace, { activeEditor: { file, editor } });
      view.refresh();
      expect(button().disabled).toBe(false);
      button().click();
      expect(replaceSelection).toHaveBeenCalledExactlyOnceWith(`${action === "insert" ? "!" : ""}[[${image.path}]]`);
      expect(buffer).toBe(`Unsaved text${action === "insert" ? "!" : ""}[[${image.path}]]`);
      expect(fake.contents.get(file.path)).toBe("Saved text");
    } finally { await view.onClose(); view.unload(); }
  });
});
