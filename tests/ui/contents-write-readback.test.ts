import { EditorSelection, EditorState, type Extension } from "@codemirror/state";
import { MarkdownView, type Editor, type EditorPosition } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NodeService } from "../../src/adapters/node-service";
import { DEFAULT_SETTINGS } from "../../src/shared/settings";
import { FolderNodeContentsView } from "../../src/ui/contents-view";
import { setLanguage, t } from "../../src/ui/i18n";
import { FakeObsidian } from "../helpers/fake-obsidian";
import { Notice } from "../mocks/obsidian";

afterEach(() => { document.body.replaceChildren(); setLanguage("auto"); Notice.messages.length = 0; });

function harness(extensions: Extension[] = [], selection = EditorSelection.single(12, 6)) {
  setLanguage("en");
  const fake = new FakeObsidian();
  const folder = fake.addFolder("Images");
  fake.addFile("Images/Images.md");
  fake.addFile("Images/photo.png");
  const file = fake.addFile("Draft.md", "Saved text");
  let state = EditorState.create({
    doc: "Start SELECT end", selection,
    extensions: [EditorState.allowMultipleSelections.of(true), ...extensions],
  });
  const position = (offset: number): EditorPosition => {
    const line = state.doc.lineAt(offset);
    return { line: line.number - 1, ch: offset - line.from };
  };
  let afterDispatch = () => {};
  const editor = {
    getValue: () => state.doc.toString(),
    listSelections: () => state.selection.ranges.map((range) => ({ anchor: position(range.anchor), head: position(range.head) })),
    posToOffset: (at: EditorPosition) => state.doc.line(at.line + 1).from + at.ch,
    replaceSelection: vi.fn((text: string) => {
      state = state.update(state.replaceSelection(text)).state;
      afterDispatch();
    }),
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
  view.setFolder(folder.path);
  view.contentEl.querySelector<HTMLButtonElement>("[data-folder-nodes-focus-key='header:selection']")!.click();
  view.contentEl.querySelector<HTMLButtonElement>(".folder-nodes-album-card")!.click();
  return {
    editor,
    selected: () => view.contentEl.querySelector(".folder-nodes-album-card")?.getAttribute("aria-pressed"),
    insert: (action: "insert" | "links") => {
      const button = view.contentEl.querySelector<HTMLButtonElement>(`[data-folder-nodes-focus-key='selection:${action}']`);
      expect(button?.disabled).toBe(false);
      button!.click();
    },
    saved: () => fake.contents.get(file.path),
    onDispatch: (callback: () => void) => { afterDispatch = callback; },
    enterReading: () => { mode = "preview"; },
    close: async () => { await view.onClose(); view.unload(); },
  };
}

describe.each(["insert", "links"] as const)("Contents %s write confirmation", (action) => {
  it.each(["reject", "rewrite"] as const)("retains the content selection when a real editor filter performs %s", async (behavior) => {
    let filtering = true;
    const test = harness([EditorState.transactionFilter.of((transaction) => {
      if (!filtering) return transaction;
      return behavior === "reject" ? [] : { changes: { from: 0, to: transaction.startState.doc.length, insert: "Concurrent content" } };
    })]);
    try {
      test.insert(action);
      expect(test.editor.replaceSelection).toHaveBeenCalledOnce();
      expect(test.editor.getValue()).toBe(behavior === "reject" ? "Start SELECT end" : "Concurrent content");
      expect(test.saved()).toBe("Saved text");
      expect(test.selected()).toBe("true");
      expect(Notice.messages.at(-1)).toBe(t("contentInsertUnconfirmed"));
      filtering = false;
      if (behavior === "reject") {
        test.insert(action);
        expect(test.editor.getValue()).toBe(`Start ${action === "insert" ? "!" : ""}[[Images/photo.png]] end`);
        expect(test.editor.replaceSelection).toHaveBeenCalledTimes(2);
        expect(test.selected()).not.toBe("true");
      }
    } finally { await test.close(); }
  });

  it("ends content selection after one exact accepted replacement", async () => {
    const test = harness();
    try {
      test.insert(action);
      expect(test.editor.getValue()).toBe(`Start ${action === "insert" ? "!" : ""}[[Images/photo.png]] end`);
      expect(test.editor.replaceSelection).toHaveBeenCalledOnce();
      expect(test.selected()).not.toBe("true");
      expect(test.saved()).toBe("Saved text");
      expect(Notice.messages).toEqual([]);
    } finally { await test.close(); }
  });

  it("preserves the accepted editor result when its target changes mode during dispatch", async () => {
    const test = harness();
    test.onDispatch(test.enterReading);
    try {
      test.insert(action);
      expect(test.editor.getValue()).toBe(`Start ${action === "insert" ? "!" : ""}[[Images/photo.png]] end`);
      expect(test.editor.replaceSelection).toHaveBeenCalledOnce();
      expect(test.selected()).toBe("true");
      expect(Notice.messages.at(-1)).toBe(t("contentInsertUnconfirmed"));
    } finally { await test.close(); }
  });
});

it("preserves the editor's multiple-selection replacement semantics", async () => {
  const test = harness([], EditorSelection.create([EditorSelection.range(12, 6), EditorSelection.cursor(16)]));
  try {
    test.insert("insert");
    expect(test.editor.getValue()).toBe("Start ![[Images/photo.png]] end![[Images/photo.png]]");
    expect(test.editor.replaceSelection).toHaveBeenCalledOnce();
    expect(test.selected()).not.toBe("true");
    expect(Notice.messages).toEqual([]);
  } finally { await test.close(); }
});
