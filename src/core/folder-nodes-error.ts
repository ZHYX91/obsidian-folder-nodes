export type FolderNodesErrorCode =
  | "clipboard_window_unavailable"
  | "complete_parent_required"
  | "created_file_open"
  | "created_node_retained"
  | "folder_unmanaged"
  | "multiple_canonical_notes"
  | "merge_note_open"
  | "node_path_required"
  | "ordering_editor_conflict"
  | "root_cannot_delete"
  | "root_cannot_hide"
  | "root_cannot_move"
  | "root_cannot_rename"
  | "selection_changed"
  | "selection_editor_changed"
  | "selection_link_not_applied"
  | "selection_source_changed"
  | "selection_table_changed"
  | "selection_wikilink_label_unsafe"
  | "source_node_changed"
  | "structural_note_multiple_editors"
  | "target_folder_unknown"
  | "target_not_complete"
  | "unmanaged_merge";

export class FolderNodesError extends Error {
  public constructor(
    public readonly code: FolderNodesErrorCode,
    public readonly values: Readonly<Record<string, string | number>> = {},
    message: string = code,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "FolderNodesError";
  }
}
