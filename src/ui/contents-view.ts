import { Menu, type Editor, ItemView, MarkdownView, Notice, setIcon, TAbstractFile, TFile, TFolder, WorkspaceLeaf } from "obsidian";

import {
  breadcrumbItems,
  contentDragPolicy,
  type ContentLinkItem,
  formatContentLinks,
  filesSectionKey,
  isContextMenuKey,
  nodeEntryVisual,
  selectionRange,
  vaultImageLink,
  siblingDropAxis,
  siblingDropZone,
  type SiblingDropAxis,
} from "./contents-interactions";
import { formatError, interfaceTextDirection, resolvedLanguage, t } from "./i18n";
import { compareNaturalNames } from "../core/ordering";
import { dirname, isCanonicalNodeNote, normalizeVaultPath, vaultEntryPath } from "../core/paths";
import type { FileIdentity, FolderIdentity } from "../core/identity";
import type { ChildOrderRecord, FolderNodeHiddenState, NodeVisual } from "../core/types";
import { gapAfter, gapBefore, insertionMarker, isGapVisible, type PlacementIntent, type PlacementPreview } from "../core/placement";
import { renderVisual } from "../presentation/render-visual";
import type { ReferenceIndex } from "../core/reference-index";
import { PlacementSession } from "../core/placement-session";
import { placementFeedback } from "../presentation/placement-feedback";
import { renderContentsStatus } from "./contents-status";
import { writeClipboardText } from "../shared/workspace-documents";

const IMAGE_EXTENSIONS = new Set(["avif", "bmp", "gif", "heic", "heif", "jpeg", "jpg", "png", "svg", "webp"]);
const VIDEO_EXTENSIONS = new Set(["m4v", "mkv", "mov", "mp4", "webm"]);
const FILE_ICONS: Record<string, string> = {
  md: "file-text", pdf: "file-text", mp3: "audio-lines", m4a: "audio-lines", ogg: "audio-lines",
  opus: "audio-lines", wav: "audio-lines", flac: "audio-lines", heic: "image", heif: "image",
};

interface ContentsService {
  getFolder(path: string): TFolder | null;
  getFile(path: string): TFile | null;
  getCanonicalFile(folderPath: string): TFile | null;
  nodeNoteCandidates(folderPath: string): TFile[];
  nodeNoteRole(file: TFile): "unique" | "conflict" | "none";
  folderIdentity(folderPath: string): FolderIdentity;
  fileIdentity(file: TFile): FileIdentity;
  isCanonicalFile(file: TFile): boolean;
  notePathForFolder(path: string): string;
  isIgnoredPath(path: string): boolean;
  isIgnoredRootPath(path: string): boolean;
  hiddenState(path: string): FolderNodeHiddenState;
  isNodeVisible(path: string): boolean;
  revealingHiddenNodes(): boolean;
  isLeafNoteExempt(path: string): boolean;
  children(path: string): ChildOrderRecord[];
  openFolderNode(path: string, newLeaf?: boolean): Promise<void>;
  previewPlacement(sourcePath: string, intent: PlacementIntent): PlacementPreview;
  placeNode(folder: TFolder, intent: PlacementIntent, stillAllowed?: () => boolean): Promise<TFolder>;
  moveFile(file: TFile, targetFolderPath: string, binding?: { readonly sourcePath: string; readonly target: TFolder }): Promise<void>;
}

interface ContentsVisuals { resolve(folder: TFolder): NodeVisual; }
interface AlbumCopyPreferences { readonly format: "embed" | "link"; readonly blankLines: boolean; }
type AlbumSortMode = "vault" | "name" | "created" | "modified";

export type ContentsMenuAnchor = MouseEvent | HTMLElement;

interface ContentsActions {
  createChild(folder: TFolder): void;
  createMissingNote(folder: TFolder): void;
  nodeMenu(anchor: ContentsMenuAnchor, folder: TFolder): void;
  entryMenu(anchor: ContentsMenuAnchor, entry: TAbstractFile, sourceFolder: TFolder): void;
  problemMenu(anchor: ContentsMenuAnchor, entry: TFolder | TFile): void;
  editVisual(folder: TFolder): void;
  openHomepage(): void;
  homepageEnabled(): boolean;
  refresh(): void;
  reportError(error: unknown): void;
  openManagement?(): void;
  showHealth?(): void;
  showHidden?(): void;
}

type NodeEntry =
  | { kind: "conflict" | "healthy" | "incomplete"; entry: TFolder }
  | { kind: "conflict" | "missing-folder"; entry: TFile };
type ContentsSection = "album" | "files" | "nodes";
interface ContentsRenderState { focusKey: string | null; neighbors: string[]; scrollTop: number; }

export const CONTENTS_VIEW_TYPE = "folder-nodes-contents";

export function isAlbumFile(file: TFile): boolean {
  const extension = file.extension.toLocaleLowerCase();
  return IMAGE_EXTENSIONS.has(extension) || VIDEO_EXTENSIONS.has(extension);
}

export class FolderNodeContentsView extends ItemView {
  private folderPath = "";
  private readonly renderExtensions = new Map<string, () => void>();
  private readonly sectionOpen: Record<ContentsSection, boolean> = { album: true, files: true, nodes: true };
  private visibleLimits: Record<ContentsSection, number> = { album: 200, files: 200, nodes: 200 };
  private selectionMode = false;
  private selectedContent = new Map<string, "file" | "media">();
  private selectionAnchor: string | null = null;
  private selectableKinds = new Map<string, "file" | "media">();
  private selectionPositions = new Map<string, number>();
  private lastEditor: { editor: Editor; file: TFile } | null = null;
  private draggedNodePath: string | null = null;
  private draggedContent: { readonly file: TFile; readonly path: string } | null = null;
  private draggedSource: HTMLElement | null = null;
  private dropTarget: HTMLElement | null = null;
  private contentDropTarget: HTMLElement | null = null;
  private readonly pendingImages = new Set<HTMLImageElement>();
  private renderedFolderPath: string | null = null;
  private albumSortMode: AlbumSortMode = "vault";
  private albumSortDescending = false;
  private readonly placementSession = new PlacementSession((path) => this.service.getFolder(path));

  public constructor(
    leaf: WorkspaceLeaf,
    private readonly service: ContentsService,
    private readonly visuals: ContentsVisuals,
    private readonly references: ReferenceIndex,
    private readonly actions: ContentsActions,
    private readonly dragEnabled = true,
    private readonly getAlbumCopyPreferences: () => AlbumCopyPreferences = () => ({ format: "embed", blankLines: false }),
  ) {
    super(leaf);
    this.registerDomEvent(this.containerEl.ownerDocument, "keydown", (event) => {
      if (event.key !== "Escape") return;
      if (this.selectionMode && !event.defaultPrevented && event.composedPath().includes(this.containerEl)) this.finishSelection();
      else this.clearAllDrag();
    });
  }

  public override getViewType(): string { return CONTENTS_VIEW_TYPE; }
  public override getDisplayText(): string { return t("nodeContents"); }
  public override getIcon(): string { return "layout-grid"; }

  public currentFolderPath(): string { return normalizeVaultPath(this.folderPath); }

  public setFolder(path: string): void {
    const normalized = normalizeVaultPath(path);
    if (normalizeVaultPath(this.folderPath) !== normalized) {
      this.finishSelection(false);
      this.visibleLimits = { album: 200, files: 200, nodes: 200 };
    }
    this.clearAllDrag();
    this.folderPath = normalized;
    this.render();
  }

  public refresh(paths?: ReadonlySet<string>): void {
    if (paths !== undefined && !this.isAffected(paths)) return;
    this.render();
  }
  public setRenderExtension(key: string, extension: () => void): void {
    this.renderExtensions.set(key, extension);
    extension();
  }
  public override async onOpen(): Promise<void> { this.render(); }
  public override async onClose(): Promise<void> {
    this.renderExtensions.clear();
    this.cancelPendingImages();
    this.clearAllDrag();
  }

  private render(): void {
    this.cancelPendingImages();
    this.clearAllDrag();
    this.captureActiveEditor();
    const container = this.contentEl;
    const requestedPath = normalizeVaultPath(this.folderPath);
    const renderState = this.renderedFolderPath === requestedPath ? this.captureRenderState(container) : null;
    container.empty();
    container.addClass("folder-nodes-contents");
    container.lang = resolvedLanguage();
    container.dir = interfaceTextDirection();
    const folder = requestedPath === "" ? this.app.vault.getRoot() : this.service.getFolder(this.folderPath);
    if (folder === null) {
      this.renderStatus(container, requestedPath, t("noCurrentNode"));
      this.runRenderExtensions();
      this.renderedFolderPath = requestedPath;
      this.restoreRenderState(container, renderState);
      return;
    }
    const folderPath = normalizeVaultPath(folder.path);
    const currentIgnored = this.service.isIgnoredPath(folderPath);
    if (!currentIgnored && !this.service.isNodeVisible(folderPath)) {
      const hidden = this.service.hiddenState(folderPath);
      this.renderStatus(container, folderPath, `${t("hiddenNodeDetail")}. ${t("hiddenByNode", { path: hidden.sourcePath ?? folderPath })}`, true);
      this.runRenderExtensions();
      this.renderedFolderPath = requestedPath;
      this.restoreRenderState(container, renderState);
      return;
    }
    const childFolders = folder.children.filter((entry): entry is TFolder => entry instanceof TFolder);
    const childOrder = new Map(this.service.children(folderPath).map(({ childPath }, index) => [childPath, index]));
    const managedFolders = (currentIgnored ? [] : childFolders.filter((entry) =>
      !this.service.isIgnoredPath(entry.path) && this.service.isNodeVisible(entry.path)))
      .sort((a, b) => (childOrder.get(a.path) ?? Number.MAX_SAFE_INTEGER) - (childOrder.get(b.path) ?? Number.MAX_SAFE_INTEGER));
    const nodeEntries: NodeEntry[] = managedFolders.map((entry) => {
      const identity = this.service.folderIdentity(entry.path);
      return { kind: identity === "conflict" ? "conflict" : identity === "node" ? "healthy" : "incomplete", entry };
    });
    const directFiles = folder.children.filter((entry): entry is TFile =>
      entry instanceof TFile && this.service.fileIdentity(entry) !== "node-note");
    const pendingNotes = currentIgnored ? [] : directFiles.filter((entry) => {
      if (entry.extension.toLocaleLowerCase() !== "md" || this.service.isLeafNoteExempt(entry.path)) return false;
      const targetPath = folderPath === "" ? entry.basename : `${folderPath}/${entry.basename}`;
      const targetFolder = this.service.getFolder(targetPath);
      return targetFolder !== null && this.service.getCanonicalFile(targetFolder.path) !== null;
    });
    nodeEntries.push(...pendingNotes.map((entry): NodeEntry => {
      const targetPath = folderPath === "" ? entry.basename : `${folderPath}/${entry.basename}`;
      const targetFolder = this.service.getFolder(targetPath);
      return { kind: targetFolder === null ? "missing-folder" : "conflict", entry };
    }));
    const album = this.sortAlbumEntries(directFiles.filter(isAlbumFile));
    const pendingPaths = new Set(pendingNotes.map((entry) => entry.path));
    const ordinaryFiles: (TFile | TFolder)[] = [
      ...childFolders.filter((entry) => currentIgnored || this.service.isIgnoredPath(entry.path)),
      ...directFiles.filter((entry) => !isAlbumFile(entry) && !pendingPaths.has(entry.path)),
    ].sort((a, b) => compareNaturalNames(a.name, b.name));
    this.selectableKinds = new Map([
      ...album.map((entry): [string, "media"] => [entry.path, "media"]),
      ...ordinaryFiles.filter((entry): entry is TFile => entry instanceof TFile).map((entry): [string, "file"] => [entry.path, "file"]),
    ]);
    for (const path of this.selectedContent.keys()) if (!this.selectableKinds.has(path)) this.selectedContent.delete(path);
    this.selectionPositions = new Map([...this.selectedContent.keys()].map((path, index) => [path, index]));
    this.renderBreadcrumb(container, folder);
    this.renderHeader(container, folder, this.selectableKinds.size > 0);
    const currentIdentity = this.service.folderIdentity(folderPath);
    if (currentIdentity === "unmanaged") this.renderStatus(container, folderPath, t("managementGuideBoundary"));
    else if (currentIdentity === "incomplete") this.renderStatus(container, folderPath,
      `${t("missingNodeNote")}: ${this.service.notePathForFolder(folderPath)}`);
    else if (currentIdentity === "conflict") this.renderStatus(container, folderPath, t("nodeConflict"));
    if (this.selectionMode) this.renderSelectionToolbar(container);
    if (nodeEntries.length + album.length + ordinaryFiles.length === 0) {
      if (currentIdentity === "node") this.renderStatus(container, folderPath, t("emptyNodeContents"));
    } else {
      if (nodeEntries.length > 0) this.renderNodes(container, nodeEntries, folderPath);
      if (album.length > 0) this.renderAlbum(container, album);
      if (ordinaryFiles.length > 0) this.renderFiles(container, ordinaryFiles);
    }
    this.runRenderExtensions();
    this.renderedFolderPath = folderPath;
    this.restoreRenderState(container, renderState);
  }

  private renderStatus(container: HTMLElement, path: string, reason: string, hidden = false): void {
    const actions: Array<{ id: string; label: string; run: () => void }> = [];
    const parentPath = dirname(path);
    if (path !== "" && this.service.getCanonicalFile(parentPath) !== null && this.service.isNodeVisible(parentPath)) {
      actions.push({ id: "parent", label: t("openParent"), run: () => {
        this.setFolder(parentPath);
        this.runAction(this.service.openFolderNode(parentPath));
      } });
    }
    if (hidden && this.actions.showHidden !== undefined) actions.push({ id: "hidden", label: t("showHiddenNodesThisSession"), run: () => this.actions.showHidden?.() });
    if (this.actions.openManagement !== undefined) actions.push({ id: "rules", label: t("viewManagementRules"), run: () => this.actions.openManagement?.() });
    if (this.actions.showHealth !== undefined) actions.push({ id: "health", label: t("health"), run: () => this.actions.showHealth?.() });
    renderContentsStatus(container, path, reason, actions);
  }

  private captureRenderState(container: HTMLElement): ContentsRenderState {
    const active = container.ownerDocument.activeElement;
    const focusKey = active !== null && container.contains(active)
      ? active.getAttribute("data-folder-nodes-focus-key")
      : null;
    if (focusKey === null) return { focusKey, neighbors: [], scrollTop: container.scrollTop };
    const keys = [...container.querySelectorAll<HTMLElement>("[data-folder-nodes-focus-key]")].map((element) => element.dataset.folderNodesFocusKey!);
    const index = keys.indexOf(focusKey);
    const neighbors = index < 0 ? [] : [...keys.slice(index + 1), ...keys.slice(0, index).reverse()];
    return { focusKey, neighbors, scrollTop: container.scrollTop };
  }

  private restoreRenderState(
    container: HTMLElement,
    state: ContentsRenderState | null,
  ): void {
    if (state === null) return;
    if (state.focusKey !== null) {
      const targets = new Map<string, HTMLElement>();
      for (const element of container.querySelectorAll<HTMLElement>("[data-folder-nodes-focus-key]:not([disabled])")) {
        const key = element.dataset.folderNodesFocusKey!;
        if (!targets.has(key)) targets.set(key, element);
      }
      const key = targets.has(state.focusKey) ? state.focusKey : state.neighbors.find((neighbor) => targets.has(neighbor));
      const target = key === undefined ? undefined : targets.get(key);
      container.tabIndex = -1;
      (target ?? container).focus({ preventScroll: true });
    }
    container.scrollTop = state.scrollTop;
  }

  private runRenderExtensions(): void {
    for (const extension of this.renderExtensions.values()) extension();
  }

  private renderBreadcrumb(container: HTMLElement, folder: TFolder): void {
    const folderPath = normalizeVaultPath(folder.path);
    const items = breadcrumbItems(this.app.vault.getName(), folderPath).filter(({ current }) => !current);
    if (items.length === 0) return;
    const breadcrumb = container.createDiv({ cls: "folder-nodes-breadcrumb", attr: { "aria-label": t("nodePath"), title: folderPath } });
    const visibleItems = items.length <= 4 ? items : [items[0]!, null, ...items.slice(-2)];
    for (const [index, item] of visibleItems.entries()) {
      if (index > 0) breadcrumb.createSpan({ cls: "folder-nodes-breadcrumb-separator", text: "/", attr: { "aria-hidden": "true" } });
      if (item === null) {
        breadcrumb.createSpan({ cls: "folder-nodes-breadcrumb-ellipsis", text: "…", attr: { "aria-hidden": "true" } });
        continue;
      }
      const button = breadcrumb.createEl("button", { text: item.label });
      button.dataset.folderNodesFocusKey = `breadcrumb:${item.path}`;
      button.addEventListener("click", () => this.setFolder(item.path));
      if (this.dragEnabled) this.bindContentDropTarget(button, item.path);
    }
  }

  private renderHeader(container: HTMLElement, folder: TFolder, hasSelectableContent: boolean): void {
    const header = container.createDiv({ cls: "folder-nodes-contents-header" });
    const folderPath = normalizeVaultPath(folder.path);
    const displayName = folderPath === "" ? this.app.vault.getName() : folder.name;
    const currentIdentity = this.service.folderIdentity(folderPath);
    const managedNode = currentIdentity === "node";
    const identity = managedNode
      ? header.createEl("button", { cls: "folder-nodes-current", attr: { "aria-label": t("openCurrentNodeNote") } })
      : header.createDiv({ cls: "folder-nodes-current" });
    if (managedNode) identity.dataset.folderNodesFocusKey = `current:${folderPath}`;
    if (this.dragEnabled) this.bindContentDropTarget(identity, folderPath);
    const resolved = managedNode ? this.visuals.resolve(folder) : null;
    if (resolved !== null && resolved.kind !== "fallback") {
      const visual = identity.createSpan({ cls: "folder-nodes-current-visual" });
      renderVisual(visual, resolved, displayName);
    }
    const title = identity.createSpan({ cls: "folder-nodes-current-title", text: displayName });
    title.setAttr("title", folderPath);
    if (currentIdentity === "conflict") title.createSpan({ cls: "folder-nodes-status-badge is-conflict", text: t("conflictStatus") });
    else if (currentIdentity === "incomplete") title.createSpan({ cls: "folder-nodes-status-badge is-incomplete", text: t("incompleteStatus") });
    else if (currentIdentity === "unmanaged") title.createSpan({ cls: "folder-nodes-status-badge is-unmanaged", text: t("unmanaged") });
    if (managedNode) identity.addEventListener("click", (event) => {
      const mouseEvent = event as MouseEvent;
      this.runAction(this.service.openFolderNode(folderPath, mouseEvent.ctrlKey || mouseEvent.metaKey));
    });
    const actions = header.createDiv({ cls: "folder-nodes-header-actions" });
    if (this.actions.homepageEnabled()) {
      const homepage = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("openHomepage") } });
      setIcon(homepage, "home");
      homepage.addEventListener("click", () => this.actions.openHomepage());
      homepage.dataset.folderNodesFocusKey = "header:homepage";
    }
    if (hasSelectableContent) {
      const select = actions.createEl("button", {
        cls: `clickable-icon${this.selectionMode ? " is-active" : ""}`,
        attr: { "aria-label": this.selectionMode ? t("finishSelection") : t("selectContent"), "aria-pressed": String(this.selectionMode) },
      });
      setIcon(select, this.selectionMode ? "check" : "list-checks");
      select.addEventListener("click", () => this.selectionMode ? this.finishSelection() : this.startSelection());
      select.dataset.folderNodesFocusKey = "header:selection";
    }
    if (managedNode) {
      const create = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("createChild") } });
      setIcon(create, "folder-plus");
      create.addEventListener("click", () => this.actions.createChild(folder));
      create.dataset.folderNodesFocusKey = "header:create";
      const more = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("moreActions", { name: displayName }) } });
      setIcon(more, "ellipsis");
      more.addEventListener("click", () => this.actions.nodeMenu(more, folder));
      more.dataset.folderNodesFocusKey = "header:menu";
    } else if (currentIdentity === "incomplete") {
      const create = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("createMissingNodeNote") } });
      setIcon(create, "file-plus");
      create.addEventListener("click", () => this.actions.createMissingNote(folder));
      create.dataset.folderNodesFocusKey = "header:complete";
    }
  }

  private renderNodes(container: HTMLElement, entries: readonly NodeEntry[], parentPath: string): void {
    const problems = entries.filter((entry) => entry.kind === "conflict" || entry.kind === "missing-folder").length;
    const section = this.section(container, "nodes", t("nodes"), entries.length, problems === 0 ? null : `${t("needsRepair")} ${problems}`);
    const grid = section.createDiv({ cls: "folder-nodes-node-grid" });
    for (const item of entries.slice(0, this.visibleLimits.nodes)) {
      const entry = item.entry;
      const resolved = item.kind === "healthy" && entry instanceof TFolder ? this.visuals.resolve(entry) : null;
      const presentation = nodeEntryVisual(item.kind, resolved);
      const problemLabel = item.kind === "incomplete" ? t("missingNodeNote") : item.kind === "conflict" ? t("nodeConflict") : t("missingNodeFolder");
      const shell = grid.createDiv({ cls: `folder-nodes-entry-shell folder-nodes-node-shell${item.kind === "conflict" || item.kind === "missing-folder" ? " is-problem" : ""}` });
      shell.dataset.nodePath = entry.path;
      const card = shell.createEl("button", { cls: "folder-nodes-node-card" });
      card.dataset.folderNodesFocusKey = `node:${entry.path}`;
      if (item.kind === "healthy" && entry instanceof TFolder && this.service.revealingHiddenNodes()) {
        const hiddenState = this.service.hiddenState(entry.path);
        if (hiddenState.sourcePath !== null) {
          const hiddenLabel = hiddenState.explicit ? t("hiddenNode") : t("hiddenByNode", { path: hiddenState.sourcePath });
          card.setAttr("title", hiddenLabel);
          card.setAttr("aria-label", `${entry.name} · ${hiddenLabel}`);
          if (hiddenState.explicit) {
            shell.createSpan({ cls: "folder-nodes-hidden-status folder-nodes-status-badge is-hidden", text: t("hiddenNode"), attr: { title: t("hiddenNodeDetail"), "aria-label": t("hiddenNodeDetail") } });
          } else shell.addClass("folder-nodes-hidden-inherited");
        }
      }
      if (item.kind !== "healthy") {
        card.setAttr("aria-label", `${entry.name} · ${problemLabel}`);
        card.setAttr("title", problemLabel);
      }
      const preview = card.createSpan({
        cls: `folder-nodes-node-visual${presentation.defaultVisual ? " is-default" : ""}${presentation.warning ? " is-warning" : ""}${item.kind === "incomplete" ? " is-missing-note" : ""}`,
      });
      renderVisual(preview, presentation.visual, entry.name);
      card.createSpan({ cls: "folder-nodes-card-title", text: entry instanceof TFile ? entry.basename : entry.name, attr: { title: entry.name } });
      card.addEventListener("click", (event) => {
        if (item.kind === "healthy" && entry instanceof TFolder) this.runAction(this.service.openFolderNode(entry.path, event.ctrlKey || event.metaKey));
        else if (entry instanceof TFolder) this.setFolder(entry.path);
        else this.runAction(this.app.workspace.getLeaf(event.ctrlKey || event.metaKey).openFile(entry));
      });
      if (item.kind === "healthy" && entry instanceof TFolder) {
        this.bindMenu(shell, card, entry, (anchor) => this.actions.nodeMenu(anchor, entry));
        if (this.dragEnabled) {
          this.bindContentDropTarget(card, entry.path);
          const handle = shell.createEl("button", {
            cls: "folder-nodes-node-drag-handle clickable-icon",
            attr: { "aria-label": t("reorderNode", { name: entry.name }), draggable: "true" },
          });
          handle.dataset.folderNodesFocusKey = `node-drag:${entry.path}`;
          setIcon(handle, "grip-vertical");
          handle.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
          });
          this.bindNodeReorderSource(handle, shell, entry.path);
          this.bindNodeReorderTarget(shell, entry, parentPath);
        }
      } else {
        this.bindMenu(shell, card, entry, (anchor) => this.actions.problemMenu(anchor, entry));
      }
    }
    this.more(section, entries.length, "nodes");
  }

  private renderAlbum(container: HTMLElement, entries: readonly TFile[]): void {
    const section = this.section(container, "album", t("album"), entries.length);
    this.renderAlbumToolbar(section);
    const grid = section.createDiv({ cls: "folder-nodes-album-grid" });
    for (const entry of entries.slice(0, this.visibleLimits.album)) {
      const extension = entry.extension.toLocaleLowerCase();
      const shell = grid.createDiv({ cls: "folder-nodes-entry-shell folder-nodes-album-shell" });
      const selected = this.selectedContent.has(entry.path);
      const card = shell.createEl("button", {
        cls: `folder-nodes-album-card${selected ? " is-selected" : ""}`,
        attr: { "aria-label": entry.name },
      });
      card.dataset.folderNodesFocusKey = `media:${entry.path}`;
      if (this.selectionMode) {
        card.setAttr("aria-pressed", String(selected));
        card.dataset.folderNodesSelectionPath = entry.path;
      }
      const preview = card.createSpan({ cls: "folder-nodes-album-preview" });
      if (IMAGE_EXTENSIONS.has(extension)) {
        this.renderStaticImage(entry, preview);
        if (extension === "gif") preview.createSpan({ cls: "folder-nodes-media-badge", text: "GIF" });
      } else {
        const icon = preview.createSpan({ cls: "folder-nodes-video-placeholder" });
        setIcon(icon, "video");
        preview.createSpan({ cls: "folder-nodes-media-badge", text: extension.toLocaleUpperCase() || t("video") });
      }
      if (!this.references.isReferenced(entry.path)) {
        const marker = preview.createSpan({
          cls: "folder-nodes-unreferenced-marker",
          attr: { "aria-label": t("unreferenced"), title: t("unreferenced") },
        });
        setIcon(marker, "link-2-off");
      }
      if (this.selectionMode) this.renderSelectionIndicator(preview, entry.path);
      card.createSpan({ cls: "folder-nodes-album-title", text: entry.basename, attr: { title: entry.name } });
      card.addEventListener("click", (event) => {
        if (this.selectionMode) this.toggleSelection(entry.path, "media", event.shiftKey);
        else this.runAction(this.app.workspace.getLeaf(event.ctrlKey || event.metaKey).openFile(entry));
      });
      const sourceFolder = entry.parent ?? this.app.vault.getRoot();
      this.bindMenu(shell, card, entry, (anchor) => this.actions.entryMenu(anchor, entry, sourceFolder));
      if (this.dragEnabled) this.bindContentDragSource(card, entry, "media");
    }
    const nextEntry = entries[this.visibleLimits.album];
    this.more(section, entries.length, "album", nextEntry === undefined ? undefined : `media:${nextEntry.path}`);
  }

  private sortAlbumEntries(entries: readonly TFile[]): TFile[] {
    if (this.albumSortMode === "vault") return [...entries];
    const sorted = [...entries].sort((left, right) => {
      if (this.albumSortMode === "name") return compareNaturalNames(left.name, right.name);
      const timestampOrder = this.albumSortMode === "created"
        ? left.stat.ctime - right.stat.ctime : left.stat.mtime - right.stat.mtime;
      return timestampOrder || compareNaturalNames(left.name, right.name);
    });
    return this.albumSortDescending ? sorted.reverse() : sorted;
  }

  private renderAlbumToolbar(section: HTMLElement): void {
    const toolbar = section.createDiv({ cls: "folder-nodes-album-toolbar" });
    const sortLabel = this.albumSortMode === "vault" ? t("albumSortVault") : this.albumSortMode === "name" ? t("albumSortName") : this.albumSortMode === "created" ? t("albumSortCreated") : t("albumSortModified");
    const sort = toolbar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": `${t("albumSort")}: ${sortLabel}`, title: `${t("albumSort")}: ${sortLabel}`, "aria-haspopup": "menu" } });
    setIcon(sort, "arrow-down-wide-narrow");
    sort.dataset.folderNodesFocusKey = "album:sort";
    sort.addEventListener("click", () => {
      const menu = new Menu();
      const options: Array<[AlbumSortMode, string]> = [["vault", t("albumSortVault")], ["name", t("albumSortName")], ["created", t("albumSortCreated")], ["modified", t("albumSortModified")]];
      for (const [mode, label] of options) menu.addItem((item) => item.setTitle(label).setChecked(this.albumSortMode === mode).onClick(() => {
        this.albumSortMode = mode;
        this.albumSortDescending = mode === "created" || mode === "modified";
        this.render();
      }));
      if (this.albumSortMode !== "vault") {
        menu.addSeparator();
        menu.addItem((item) => item.setTitle(t("albumSortAscending")).setChecked(!this.albumSortDescending).onClick(() => { this.albumSortDescending = false; this.render(); }));
        menu.addItem((item) => item.setTitle(t("albumSortDescending")).setChecked(this.albumSortDescending).onClick(() => { this.albumSortDescending = true; this.render(); }));
      }
      const rect = sort.getBoundingClientRect();
      menu.showAtPosition({ x: rect.left, y: rect.bottom, width: rect.width }, sort.ownerDocument);
    });
    const copy = toolbar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("copyAlbumImageLinks"), title: t("copyAlbumImageLinks") } });
    setIcon(copy, "copy");
    copy.dataset.folderNodesFocusKey = "album:copy";
    copy.addEventListener("click", () => void this.copyAlbumImageLinks());
  }

  private async copyAlbumImageLinks(): Promise<void> {
    const folder = this.service.getFolder(this.folderPath) ?? (this.folderPath === "" ? this.app.vault.getRoot() : null);
    if (folder === null) return;
    const images = this.sortAlbumEntries(folder.children.filter((entry): entry is TFile => entry instanceof TFile && IMAGE_EXTENSIONS.has(entry.extension.toLocaleLowerCase())));
    if (images.length === 0) { new Notice(t("noAlbumImagesToCopy")); return; }
    const preferences = this.getAlbumCopyPreferences();
    const items: ContentLinkItem[] = images.map((file) => ({ kind: "media", link: vaultImageLink(file.path, file.name) }));
    const text = formatContentLinks(items, preferences.format === "link", preferences.blankLines);
    try {
      await writeClipboardText(this.containerEl.ownerDocument, text);
      new Notice(t("albumImageLinksCopied", { count: images.length }));
    } catch (error) { this.actions.reportError(error); }
  }

  private renderFiles(container: HTMLElement, entries: readonly (TFile | TFolder)[]): void {
    const hasFolders = entries.some((entry) => entry instanceof TFolder);
    const section = this.section(container, "files", t(filesSectionKey(hasFolders)), entries.length);
    const list = section.createDiv({ cls: "folder-nodes-file-list" });
    for (const entry of entries.slice(0, this.visibleLimits.files)) {
      const shell = list.createDiv({ cls: "folder-nodes-entry-shell folder-nodes-file-shell" });
      const selected = entry instanceof TFile && this.selectedContent.has(entry.path);
      const row = shell.createEl("button", {
        cls: `folder-nodes-file-row${selected ? " is-selected" : ""}`,
      });
      row.dataset.folderNodesFocusKey = `${entry instanceof TFolder ? "folder" : "file"}:${entry.path}`;
      if (this.selectionMode && entry instanceof TFile) {
        row.setAttr("aria-pressed", String(selected));
        row.dataset.folderNodesSelectionPath = entry.path;
      }
      if (this.selectionMode && entry instanceof TFile) this.renderSelectionIndicator(row, entry.path);
      const icon = row.createSpan({ cls: "folder-nodes-file-icon" });
      if (entry instanceof TFolder) setIcon(icon, "folder");
      else setIcon(icon, FILE_ICONS[entry.extension.toLocaleLowerCase()] ?? "file");
      row.createSpan({ cls: "folder-nodes-file-name", text: entry.name, attr: { title: entry.name } });
      if (entry instanceof TFolder && this.service.folderIdentity(entry.path) === "unmanaged") row.createSpan({ cls: "folder-nodes-status-badge is-unmanaged", text: t("unmanaged") });
      if (entry instanceof TFile) {
        const fileIdentity = this.service.fileIdentity(entry);
        if (fileIdentity === "conflict") row.createSpan({ cls: "folder-nodes-status-badge is-conflict", text: t("conflictStatus") });
        else if (fileIdentity === "unmanaged") row.createSpan({ cls: "folder-nodes-status-badge is-unmanaged", text: t("unmanaged") });
        else if (fileIdentity === "incomplete") row.createSpan({ cls: "folder-nodes-status-badge is-incomplete", text: t("incompleteStatus") });
      }
      if (entry instanceof TFolder) row.createSpan({ cls: "folder-nodes-file-extension", text: t("folderType") });
      if (entry instanceof TFile && entry.extension !== "") row.createSpan({ cls: "folder-nodes-file-extension", text: entry.extension.toLocaleUpperCase() });
      if (entry instanceof TFile && !this.references.isReferenced(entry.path)) {
        const marker = row.createSpan({
          cls: "folder-nodes-unreferenced-file",
          attr: { "aria-label": t("unreferenced"), title: t("unreferenced") },
        });
        setIcon(marker, "link-2-off");
      }
      row.addEventListener("click", (event) => {
        if (entry instanceof TFolder) this.setFolder(entry.path);
        else if (this.selectionMode) this.toggleSelection(entry.path, "file", event.shiftKey);
        else this.runAction(this.app.workspace.getLeaf(event.ctrlKey || event.metaKey).openFile(entry));
      });
      this.bindMenu(shell, row, entry, (anchor) => this.actions.entryMenu(anchor, entry, folderForEntry(entry, this.app.vault.getRoot())));
      if (this.dragEnabled && entry instanceof TFile) {
        this.bindContentDragSource(row, entry, "file");
      }
    }
    this.more(section, entries.length, "files");
  }

  private renderStaticImage(file: TFile, preview: HTMLElement): void {
    const canvas = preview.createEl("canvas", { attr: { role: "img", "aria-label": file.basename } });
    const ImageConstructor = preview.ownerDocument.defaultView?.Image ?? Image;
    const source = new ImageConstructor();
    this.pendingImages.add(source);
    source.addEventListener("load", () => {
      this.pendingImages.delete(source);
      if (!preview.isConnected) return;
      const scale = Math.min(1, 512 / Math.max(source.naturalWidth, source.naturalHeight));
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
      canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
    }, { once: true });
    source.addEventListener("error", () => {
      this.pendingImages.delete(source);
      if (!preview.isConnected) return;
      canvas.remove();
      const icon = preview.createSpan({ cls: "folder-nodes-video-placeholder" });
      setIcon(icon, "image");
    }, { once: true });
    source.src = this.app.vault.getResourcePath(file);
  }

  private cancelPendingImages(): void {
    for (const image of this.pendingImages) image.src = "";
    this.pendingImages.clear();
  }

  private renderSelectionToolbar(container: HTMLElement): void {
    const toolbar = container.createDiv({ cls: "folder-nodes-selection-toolbar", attr: { role: "toolbar", "aria-label": t("selectContent") } });
    const summary = toolbar.createDiv({ cls: "folder-nodes-selection-summary" });
    summary.createSpan({ cls: "folder-nodes-selection-count", text: t("selectedCount", { count: this.selectedContent.size }) });
    const target = this.liveEditorTarget()?.file ?? null;
    summary.createSpan({
      cls: `folder-nodes-selection-target${target === null ? " is-missing" : ""}`,
      text: target === null ? t("noActiveEditor") : t("targetNoteValue", { name: target.basename }),
    });
    const actions = toolbar.createDiv({ cls: "folder-nodes-selection-actions" });
    const insert = actions.createEl("button", { cls: "mod-cta", text: t("insertSelected") });
    insert.disabled = this.selectedContent.size === 0 || target === null;
    insert.addEventListener("click", () => this.insertSelected(false));
    const links = actions.createEl("button", { text: t("insertAsLinks") });
    links.disabled = insert.disabled;
    links.addEventListener("click", () => this.insertSelected(true));
    const copy = actions.createEl("button", { text: t("copySelectedLinks") });
    copy.disabled = this.selectedContent.size === 0;
    copy.addEventListener("click", () => void this.copySelectedLinks());
    const clear = actions.createEl("button", { text: t("clearSelection") });
    clear.disabled = this.selectedContent.size === 0;
    clear.addEventListener("click", () => {
      this.selectedContent.clear();
      this.selectionAnchor = null;
      this.render();
    });
    const finish = actions.createEl("button", { text: t("finishSelection") });
    finish.addEventListener("click", () => this.finishSelection());
    for (const [key, button] of [["insert", insert], ["links", links], ["copy", copy], ["clear", clear], ["finish", finish]] as const) {
      button.dataset.folderNodesFocusKey = `selection:${key}`;
    }
  }

  private startSelection(): void {
    this.selectionMode = true;
    this.render();
  }

  private finishSelection(render = true): void {
    this.selectionMode = false;
    this.selectedContent.clear();
    this.selectionAnchor = null;
    if (render) this.render();
  }

  private toggleSelection(path: string, kind: "file" | "media", extend: boolean): void {
    if (extend && this.selectionAnchor !== null) {
      const entries = this.containerEl.querySelectorAll<HTMLElement>(".folder-nodes-section[open] [data-folder-nodes-selection-path]");
      const order = Array.from(entries, (entry) => entry.dataset.folderNodesSelectionPath!);
      const range = selectionRange(order, this.selectionAnchor, path);
      if (range.length > 0) {
        for (const selectedPath of range) {
          const selectedKind = this.selectableKinds.get(selectedPath);
          if (selectedKind !== undefined) this.selectedContent.set(selectedPath, selectedKind);
        }
        this.render();
        return;
      }
    }
    if (this.selectedContent.has(path)) this.selectedContent.delete(path);
    else this.selectedContent.set(path, kind);
    this.selectionAnchor = path;
    this.render();
  }

  private renderSelectionIndicator(container: HTMLElement, path: string): void {
    const index = this.selectionPositions.get(path) ?? -1;
    const indicator = container.createSpan({
      cls: `folder-nodes-selection-indicator${index >= 0 ? " is-selected" : ""}`,
      attr: { "aria-hidden": "true" },
    });
    if (index >= 0) indicator.setText(String(index + 1));
    else setIcon(indicator, "circle");
  }

  private insertSelected(allAsLinks: boolean): void {
    const target = this.liveEditorTarget();
    if (target === null) {
      new Notice(t("noActiveEditor"));
      return;
    }
    const text = this.contentLinkText([...this.selectedContent.entries()].map(([path, kind]) => ({ path, kind })), allAsLinks, target.file.path);
    if (text === "") return;
    const sourcePath = target.file.path;
    const targetIsCurrent = (): boolean => {
      const current = this.liveEditorTarget();
      return current?.editor === target.editor && current.file === target.file && target.file.path === sourcePath;
    };
    let confirmed = false;
    try {
      const source = target.editor.getValue();
      const ranges = target.editor.listSelections().map(({ anchor, head }) => {
        const start = target.editor.posToOffset(anchor);
        const end = target.editor.posToOffset(head);
        return { from: Math.min(start, end), to: Math.max(start, end) };
      }).sort((a, b) => b.from - a.from);
      let expected = source;
      for (const range of ranges) expected = expected.slice(0, range.from) + text + expected.slice(range.to);
      if (ranges.length > 0 && targetIsCurrent() && target.editor.getValue() === source) {
        // replaceSelection keeps the host's multiple-cursor behavior. A filter may
        // reject or rewrite it; never clear the content selection on dispatch alone.
        target.editor.replaceSelection(text);
        confirmed = targetIsCurrent() && target.editor.getValue() === expected;
      }
    } catch {
      // The host may throw before or after applying an edit. Keep its actual result
      // and the user's content selection; a compensating write could overwrite it.
    }
    if (!confirmed) {
      new Notice(t("contentInsertUnconfirmed"));
      return;
    }
    this.finishSelection();
  }

  private async copySelectedLinks(): Promise<void> {
    const items = this.contentLinkItems([...this.selectedContent.entries()].map(([path, kind]) => ({ path, kind })));
    const text = formatContentLinks(items);
    if (text === "") return;
    try {
      await writeClipboardText(this.containerEl.ownerDocument, text);
      new Notice(t("selectedLinksCopied", { count: items.length }));
    } catch (error) {
      this.actions.reportError(error);
    }
  }

  private contentLinkText(
    entries: readonly { path: string; kind: "file" | "media" }[],
    allAsLinks: boolean,
    sourcePath = this.lastEditor?.file.path ?? this.service.notePathForFolder(this.folderPath),
  ): string {
    return formatContentLinks(this.contentLinkItems(entries, sourcePath), allAsLinks);
  }

  private contentLinkItems(
    entries: readonly { path: string; kind: "file" | "media" }[],
    sourcePath = this.lastEditor?.file.path ?? this.service.notePathForFolder(this.folderPath),
  ): ContentLinkItem[] {
    return entries.flatMap(({ path, kind }) => {
      const file = this.app.vault.getAbstractFileByPath(path);
      return file instanceof TFile ? [{ kind, link: this.app.fileManager.generateMarkdownLink(file, sourcePath) }] : [];
    });
  }

  private liveEditorTarget(): { editor: Editor; file: TFile } | null {
    const target = this.lastEditor;
    if (target === null || this.app.vault.getAbstractFileByPath(target.file.path) !== target.file) return null;
    let live = false;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView && leaf.view.file === target.file && leaf.view.editor === target.editor
        && leaf.view.getMode() === "source") live = true;
    });
    return live ? target : null;
  }

  private captureActiveEditor(): void {
    const active = this.app.workspace.activeEditor;
    if (active?.editor !== undefined && active.file !== null) this.lastEditor = { editor: active.editor, file: active.file };
  }

  private isAffected(paths: ReadonlySet<string>): boolean {
    const current = normalizeVaultPath(this.folderPath);
    const notePath = normalizeVaultPath(this.service.notePathForFolder(current));
    for (const rawPath of paths) {
      const path = normalizeVaultPath(rawPath);
      if (path === notePath || path === current || dirname(path) === current) return true;
      if (isCanonicalNodeNote(path)) {
        const nodeFolder = dirname(path);
        if (dirname(nodeFolder) === current || current.startsWith(`${nodeFolder}/`)) return true;
      }
    }
    return false;
  }

  private bindMenu(
    shell: HTMLElement,
    primary: HTMLButtonElement,
    entry: TAbstractFile,
    open: (anchor: ContentsMenuAnchor) => void,
  ): void {
    shell.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      open(event);
    });
    primary.addEventListener("keydown", (event) => {
      if (!isContextMenuKey(event)) return;
      event.preventDefault();
      event.stopPropagation();
      open(primary);
    });
    const more = shell.createEl("button", {
      cls: "folder-nodes-entry-menu clickable-icon",
      attr: { "aria-label": t("moreActions", { name: entry.name }), draggable: "false" },
    });
    const primaryFocusKey = primary.dataset.folderNodesFocusKey;
    if (primaryFocusKey !== undefined) more.dataset.folderNodesFocusKey = `${primaryFocusKey}:menu`;
    setIcon(more, "more-horizontal");
    more.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      open(more);
    });
  }

  private bindNodeReorderSource(handle: HTMLElement, shell: HTMLElement, path: string): void {
    handle.addEventListener("dragstart", (event) => {
      this.clearAllDrag();
      this.draggedNodePath = path;
      const source = this.service.getFolder(path);
      if (source !== null) this.placementSession.start(source);
      this.draggedSource = shell;
      shell.addClass("folder-nodes-is-dragging");
      event.dataTransfer?.setData("application/x-folder-nodes-order", path);
      if (event.dataTransfer !== null) event.dataTransfer.effectAllowed = "move";
    });
    handle.addEventListener("dragend", () => this.clearNodeDrag());
  }

  private bindNodeReorderTarget(element: HTMLElement, target: TFolder, parentPath: string): void {
    const targetPath = target.path;
    const previewAt = (sourcePath: string, zone: "after" | "before"): PlacementPreview => {
      if (target.path !== targetPath || this.service.getFolder(targetPath) !== target) return { kind: "blocked", reason: t("errorStalePlacement") };
      const intent = this.nodeReorderIntent(targetPath, parentPath, zone);
      return intent === null ? { kind: "blocked", reason: "invalid_drop_target" } : this.service.previewPlacement(sourcePath, intent);
    };
    const previewReorder = (event: DragEvent): void => {
      const sourcePath = this.draggedNodePath;
      if (sourcePath === null) return;
      event.preventDefault();
      event.stopPropagation();
      const placement = this.nodeDropPlacement(element, event);
      const preview = previewAt(sourcePath, placement.zone);
      const renderable = preview.kind === "ready" && this.markNodePlacement(element, preview.intent, placement.axis);
      if (preview.kind === "ready" && renderable && this.placementSession.continuePreview(preview.intent)) {
        placementFeedback(this.contentEl, null);
        if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "move";
        return;
      }
      this.clearDropTarget();
      placementFeedback(this.contentEl, preview.kind === "blocked" ? formatError(new Error(preview.reason))
        : preview.kind === "ready" ? t(renderable ? "errorStalePlacement" : "errorHiddenGap") : null);
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "none";
    };
    // Chromium can enter another child of the same card just before release, without a final dragover.
    element.addEventListener("dragenter", previewReorder);
    element.addEventListener("dragover", previewReorder);
    element.addEventListener("dragleave", (event) => this.onDragLeave(event, element));
    element.addEventListener("drop", (event) => {
      const sourcePath = this.draggedNodePath;
      if (sourcePath === null) return;
      event.preventDefault();
      event.stopPropagation();
      const placement = this.nodeDropPlacement(element, event);
      const preview = previewAt(sourcePath, placement.zone);
      const source = this.service.getFolder(sourcePath);
      const renderable = preview.kind === "ready" && this.markNodePlacement(element, preview.intent, placement.axis);
      const accepted = preview.kind === "ready" ? this.placementSession.commit(preview.intent) : null;
      this.clearNodeDrag();
      if (source !== null && preview.kind === "ready" && renderable && accepted !== null) this.finishDrop(this.service.placeNode(accepted.source, accepted.intent, accepted.stillAllowed));
      else if (preview.kind === "blocked") this.actions.reportError(new Error(preview.reason));
      else if (preview.kind === "ready") this.actions.reportError(new Error(t(renderable ? "errorStalePlacement" : "errorHiddenGap")));
    });
  }

  private nodeReorderIntent(targetPath: string, parentPath: string, zone: "after" | "before"): PlacementIntent | null {
    if (this.draggedNodePath === null || this.draggedNodePath === targetPath) return null;
    const siblings = this.service.children(parentPath).filter(({ childPath }) => childPath !== this.draggedNodePath);
    const paths = siblings.map(({ childPath }) => childPath);
    if (!paths.includes(targetPath)) return null;
    return { kind: "insert", gap: zone === "before" ? gapBefore(paths, targetPath, parentPath) : gapAfter(paths, targetPath, parentPath) };
  }

  private markNodePlacement(hit: HTMLElement, intent: PlacementIntent, axis: SiblingDropAxis): boolean {
    if (intent.kind !== "insert") return false;
    if (!isGapVisible(intent.gap, (path) => this.service.isNodeVisible(path))) return false;
    const grid = hit.parentElement;
    if (grid === null) return false;
    const marker = insertionMarker(intent.gap);
    if (marker === null) return false;
    for (const shell of grid.querySelectorAll<HTMLElement>(":scope > .folder-nodes-node-shell[data-node-path]")) {
      if (shell.dataset.nodePath !== marker.path) continue;
      this.markDrop(shell, marker.edge, axis);
      return true;
    }
    return false;
  }

  private nodeDropPlacement(element: HTMLElement, event: DragEvent): { axis: SiblingDropAxis; zone: "after" | "before" } {
    const shells = element.parentElement === null
      ? [element]
      : Array.from(element.parentElement.children).filter((child): child is HTMLElement =>
        child.instanceOf(HTMLElement) && child.matches(".folder-nodes-node-shell"));
    const axis = siblingDropAxis(shells.map((shell) => shell.getBoundingClientRect()));
    const styleTarget = element.parentElement ?? element;
    const rightToLeft = (element.ownerDocument.defaultView?.getComputedStyle(styleTarget) ?? getComputedStyle(styleTarget)).direction === "rtl";
    return {
      axis,
      zone: siblingDropZone(element.getBoundingClientRect(), event, axis, rightToLeft),
    };
  }

  private bindContentDragSource(element: HTMLElement, file: TFile, kind: "file" | "media"): void {
    element.setAttr("draggable", "true");
    element.addEventListener("dragstart", (event) => {
      this.clearAllDrag();
      const selected = this.selectionMode && this.selectedContent.has(file.path)
        ? [...this.selectedContent.entries()].map(([path, selectedKind]) => ({ path, kind: selectedKind }))
        : [{ path: file.path, kind }];
      const text = this.contentLinkText(selected, false);
      if (text === "" || event.dataTransfer === null) {
        event.preventDefault();
        return;
      }
      this.draggedSource = element;
      element.addClass("folder-nodes-is-dragging");
      event.dataTransfer.setData("text/plain", text);
      const policy = contentDragPolicy(selected.length);
      if (policy.internalMove) {
        this.draggedContent = { file, path: file.path };
        event.dataTransfer.setData("application/x-folder-nodes-file", file.path);
      }
      event.dataTransfer.effectAllowed = policy.effectAllowed;
    });
    element.addEventListener("dragend", () => {
      this.clearContentDrag();
    });
  }

  private bindContentDropTarget(element: HTMLElement, targetFolderPath: string): void {
    const target = this.service.getFolder(targetFolderPath);
    element.addEventListener("dragover", (event) => {
      if (this.draggedContent === null) return;
      event.preventDefault();
      event.stopPropagation();
      if (this.contentDropTarget !== element) this.clearContentDropTarget();
      this.contentDropTarget = element;
      element.addClass("folder-nodes-content-drop-into");
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "move";
    });
    element.addEventListener("dragleave", (event) => {
      const NodeConstructor = element.ownerDocument.defaultView?.Node;
      if (NodeConstructor !== undefined && event.relatedTarget instanceof NodeConstructor && element.contains(event.relatedTarget)) return;
      if (this.contentDropTarget === element) this.clearContentDropTarget();
    });
    element.addEventListener("drop", (event) => {
      const source = this.draggedContent;
      if (source === null) return;
      event.preventDefault();
      event.stopPropagation();
      this.clearContentDrag();
      if (source.file.path !== source.path || this.service.getFile(source.path) !== source.file
        || target === null || vaultEntryPath(target.path) !== vaultEntryPath(targetFolderPath)
        || this.service.getFolder(targetFolderPath) !== target) {
        this.actions.reportError(new Error(t("errorStalePlacement")));
        return;
      }
      this.finishDrop(this.service.moveFile(source.file, targetFolderPath, { sourcePath: source.path, target }));
    });
  }

  private markDrop(element: HTMLElement, zone: "before" | "after", axis: SiblingDropAxis): void {
    if (this.dropTarget !== element) this.clearDropTarget();
    this.dropTarget = element;
    element.removeClass(
      "folder-nodes-node-drop-before", "folder-nodes-node-drop-after",
      "folder-nodes-node-drop-horizontal", "folder-nodes-node-drop-vertical",
    );
    element.addClass(`folder-nodes-node-drop-${zone}`, `folder-nodes-node-drop-${axis}`);
  }

  private onDragLeave(event: DragEvent, element: HTMLElement): void {
    const NodeConstructor = element.ownerDocument.defaultView?.Node;
    if (NodeConstructor !== undefined && event.relatedTarget instanceof NodeConstructor && element.contains(event.relatedTarget)) return;
    if (this.dropTarget === element) this.clearDropTarget();
  }

  private finishDrop(operation: Promise<unknown>): void {
    void operation.then(() => this.actions.refresh()).catch((error) => this.actions.reportError(error));
  }

  private runAction(operation: Promise<unknown>): void {
    void operation.catch((error) => this.actions.reportError(error));
  }

  private clearDropTarget(): void {
    this.dropTarget?.removeClass(
      "folder-nodes-node-drop-before", "folder-nodes-node-drop-after",
      "folder-nodes-node-drop-horizontal", "folder-nodes-node-drop-vertical",
    );
    this.dropTarget = null;
  }

  private clearNodeDrag(): void {
    this.placementSession.clear();
    placementFeedback(this.contentEl, null);
    this.clearDropTarget();
    this.draggedSource?.removeClass("folder-nodes-is-dragging");
    this.draggedSource = null;
    this.draggedNodePath = null;
  }

  private clearContentDropTarget(): void {
    this.contentDropTarget?.removeClass("folder-nodes-content-drop-into");
    this.contentDropTarget = null;
  }

  private clearContentDrag(): void {
    this.clearContentDropTarget();
    this.draggedSource?.removeClass("folder-nodes-is-dragging");
    this.draggedSource = null;
    this.draggedContent = null;
  }

  private clearAllDrag(): void {
    this.clearNodeDrag();
    this.clearContentDrag();
  }

  private section(container: HTMLElement, key: ContentsSection, label: string, count: number, detail: string | null = null): HTMLElement {
    const details = container.createEl("details", { cls: "folder-nodes-section" });
    details.open = this.sectionOpen[key];
    const summary = details.createEl("summary");
    summary.dataset.folderNodesFocusKey = `section:${key}`;
    summary.createSpan({ cls: "folder-nodes-section-label", text: detail === null ? label : `${label} · ${detail}` });
    summary.createSpan({ cls: "folder-nodes-section-count", text: String(count), attr: { "aria-label": `${label}: ${count}` } });
    details.addEventListener("toggle", () => { this.sectionOpen[key] = details.open; });
    return details;
  }

  private more(container: HTMLElement, total: number, section: ContentsSection, nextFocusKey?: string): void {
    const limit = this.visibleLimits[section];
    if (total <= limit) return;
    const count = Math.min(200, total - limit);
    const more = container.createEl("button", { cls: "folder-nodes-more", text: t("showMore", { count }) });
    more.dataset.folderNodesFocusKey = `more:${section}`;
    more.addEventListener("click", () => {
      this.visibleLimits[section] += 200;
      this.render();
      if (nextFocusKey !== undefined) {
        const entries = this.containerEl.querySelectorAll<HTMLElement>("[data-folder-nodes-focus-key]");
        Array.from(entries).find((entry) => entry.dataset.folderNodesFocusKey === nextFocusKey)?.focus();
      }
    });
  }
}

function folderForEntry(entry: TAbstractFile, root: TFolder): TFolder {
  return entry.parent ?? root;
}
