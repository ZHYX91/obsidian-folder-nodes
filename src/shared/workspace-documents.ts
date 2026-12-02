import { FolderNodesError } from "../core/folder-nodes-error";

export function workspaceDocumentWindow(document: Document): Document["defaultView"] {
  const view = document.defaultView;
  return view?.closed ? null : view;
}

export async function writeClipboardText(document: Document | null, text: string): Promise<void> {
  const owner = document === null ? null : workspaceDocumentWindow(document);
  if (owner?.navigator.clipboard?.writeText === undefined) throw new FolderNodesError("clipboard_window_unavailable");
  await owner.navigator.clipboard.writeText(text);
}

export function liveWorkspaceDocuments(documents: Iterable<Document>): Set<Document> {
  return new Set(Array.from(documents).filter((document) => workspaceDocumentWindow(document) !== null));
}
