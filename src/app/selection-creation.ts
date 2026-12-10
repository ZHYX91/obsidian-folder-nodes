import type { App, Editor, MarkdownView, TFile } from "obsidian";
import type { NodeService } from "../adapters/node-service";
import { formatObsidianTimestamp } from "../adapters/obsidian-timestamp-formatter";
import { FolderNodesError } from "../core/folder-nodes-error";
import { buildNodeName } from "../core/naming";
import { normalizeVaultPath, sanitizeNodeName } from "../core/paths";
import { classifySelectionTableContext, matchesTableLinkWriteback, prepareSelectionLink } from "../core/selection-link";
import type { FolderNodesSettings } from "../core/types";
import { findSourceEditorView } from "../presentation/source-editor";

const TABLE_LINK_READBACK_TIMEOUT_MS = 500;
const TABLE_LINK_READBACK_INTERVAL_MS = 25;

type SelectionCreationPreview =
  | { error: "selectionCrossesTableCells" | "selectionTableSyntax" | "errorSelectionEditorChanged" | "invalidTimestampFormat" }
  | { parentPath: string; nodeName: string; alias: string | null; create: (nodeName?: string) => Promise<TFile> };

export function prepareSelectionCreation(
  app: App,
  service: NodeService,
  settings: FolderNodesSettings,
  editor: Editor,
  file: TFile | null,
  isActive: () => boolean,
): SelectionCreationPreview | null {
  const selection = editor.getSelection();
  if (file === null || selection.trim() === "") return null;
  const sourcePath = file.path;
  const from = { ...editor.getCursor("from") };
  const to = { ...editor.getCursor("to") };
  const originalSource = editor.getValue();
  const tableContext = classifySelectionTableContext(from, to, originalSource);
  if (tableContext === "cross-cell" || tableContext === "table-structure") {
    return { error: tableContext === "cross-cell" ? "selectionCrossesTableCells" : "selectionTableSyntax" };
  }
  const tableSelection = tableContext === "single-cell" ? {
    source: originalSource, from: editor.posToOffset(from), to: editor.posToOffset(to),
  } : null;
  if (tableSelection !== null && tableSelection.source.slice(tableSelection.from, tableSelection.to) !== selection) {
    return { error: "errorSelectionEditorChanged" };
  }
  const folder = service.folderForFile(file) ?? app.vault.getRoot();
  const cursorLine = from.line;
  const heading = app.metadataCache.getFileCache(file)?.headings
    ?.filter((item) => item.position.start.line <= cursorLine)
    .at(-1)?.heading ?? "";
  let name: string;
  try {
    name = sanitizeNodeName(buildNodeName({
      selection,
      currentFile: file.basename,
      currentNode: normalizeVaultPath(folder.path) === "" ? app.vault.getName() : folder.name,
      currentHeading: heading,
      now: new Date(),
    }, settings.prefix, settings.suffix, formatObsidianTimestamp));
  } catch {
    return { error: "invalidTimestampFormat" };
  }
  const parentPath = normalizeVaultPath(folder.path);
  const alias = settings.addSelectionAlias ? selection.trim() : null;
  const label = selection.trim().replace(/\s+/gu, " ");
  const findSourceView = (): MarkdownView | null => findSourceEditorView(app, file, sourcePath, editor);
  const create = async (nodeName = name): Promise<TFile> => {
    const assertSelectionCurrent = (): MarkdownView => {
      if (!isActive()) throw new FolderNodesError("selection_editor_changed");
      if (editor.getSelection() !== selection) throw new FolderNodesError("selection_changed", {}, "Selection changed after preview");
      if (file.path !== sourcePath || app.vault.getAbstractFileByPath(sourcePath) !== file) throw new FolderNodesError("selection_source_changed", {}, "Source note changed after preview");
      const currentFrom = editor.getCursor("from");
      const currentTo = editor.getCursor("to");
      if (currentFrom.line !== from.line || currentFrom.ch !== from.ch || currentTo.line !== to.line || currentTo.ch !== to.ch) throw new FolderNodesError("selection_changed", {}, "Selection changed after preview");
      const currentSource = editor.getValue();
      if (currentSource !== originalSource && classifySelectionTableContext(currentFrom, currentTo, currentSource) !== tableContext) throw new FolderNodesError("selection_table_changed", {}, "Table structure changed after preview");
      const view = findSourceView();
      if (view === null) throw new FolderNodesError("selection_editor_changed", {}, "Source editor changed after preview");
      if (tableSelection !== null && (currentSource !== tableSelection.source || view.getViewData() !== tableSelection.source)) {
        throw new FolderNodesError("selection_source_changed", {}, "Table source changed after preview");
      }
      return view;
    };
    const sourceView = assertSelectionCurrent();
    const options = alias === null ? { body: selection } : { alias, body: selection };
    const note = await service.createNode(parentPath, nodeName, options, folder);
    let linkDispatched = false;
    try {
      await service.withUnchangedCreatedNode(note, async () => {
        const link = prepareSelectionLink(app.fileManager.generateMarkdownLink(note, sourcePath, undefined, label), label, tableContext);
        if (assertSelectionCurrent() !== sourceView) throw new FolderNodesError("selection_editor_changed");
        const viewStillBound = (): boolean => isActive() && findSourceView() === sourceView;
        if (tableSelection === null) {
          const source = editor.getValue();
          const start = editor.posToOffset(from);
          const end = editor.posToOffset(to);
          if (source.slice(start, end) !== selection) throw new FolderNodesError("selection_changed");
          const expected = source.slice(0, start) + link + source.slice(end);
          // Change only the validated range, even when the editor has other selections.
          linkDispatched = true;
          editor.replaceRange(link, from, to);
          if (!viewStillBound()) throw new FolderNodesError("selection_editor_changed");
          if (editor.getValue() !== expected) throw new FolderNodesError("selection_link_not_applied");
        } else {
          const { source, from: start, to: end } = tableSelection;
          const expected = source.slice(0, start) + link + source.slice(end);
          const matchesExpected = (value: string): boolean => value === expected
            || (value !== source && matchesTableLinkWriteback(expected, value, from.line));
          // The active selection can belong to the native cell editor. Send a
          // bounded change to the verified Markdown editor and read it back.
          linkDispatched = true;
          editor.transaction({ changes: [{ from, to, text: link }] }, "folder-nodes-selection-link");
          // The embedded cell editor can update the source editor and saveable
          // view at different times. An old readback does not reject the write.
          const deadline = performance.now() + TABLE_LINK_READBACK_TIMEOUT_MS;
          for (;;) {
            if (!viewStillBound()) throw new FolderNodesError("selection_editor_changed");
            const actual = editor.getValue();
            const savable = sourceView.getViewData();
            const editorMatches = matchesExpected(actual);
            const viewMatches = savable === actual ? editorMatches : matchesExpected(savable);
            if (editorMatches && viewMatches) break;
            if ((!editorMatches && actual !== source) || (!viewMatches && savable !== source)) {
              throw new FolderNodesError("selection_source_changed");
            }
            const remaining = deadline - performance.now();
            if (remaining <= 0) throw new FolderNodesError("selection_link_not_applied");
            await new Promise<void>((resolve) => window.setTimeout(resolve, Math.min(remaining, TABLE_LINK_READBACK_INTERVAL_MS)));
          }
          await sourceView.save();
          if (!viewStillBound()) throw new FolderNodesError("selection_editor_changed");
          if (!matchesExpected(editor.getValue()) || !matchesExpected(sourceView.getViewData())) {
            throw new FolderNodesError("selection_source_changed");
          }
        }
      });
    } catch (error) {
      if (linkDispatched) {
        throw new FolderNodesError("created_node_retained", { paths: note.path }, "The source may still link to the new node", { cause: error });
      }
      if (note.parent !== null) {
        try { await service.rollbackCreatedNode(note); }
        catch (rollbackError) {
          throw new AggregateError([error, rollbackError], "Selection replacement failed and the new node could not be rolled back", { cause: error });
        }
      }
      throw error;
    }
    return note;
  };
  return { parentPath, nodeName: name, alias, create };
}
