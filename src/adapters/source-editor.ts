import { type App, type Editor, MarkdownView, type TFile } from "obsidian";

export function findSourceEditorView(app: App, file: TFile, path: string, editor: Editor): MarkdownView | null {
  if (file.path !== path || app.vault.getAbstractFileByPath(path) !== file) return null;
  let target: MarkdownView | null = null;
  app.workspace.iterateAllLeaves(({ view }) => {
    if (view instanceof MarkdownView && view.file === file && view.editor === editor && view.getMode() === "source") {
      target = view;
    }
  });
  return target;
}
