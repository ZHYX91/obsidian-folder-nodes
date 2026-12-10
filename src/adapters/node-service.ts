import {
  App,
  normalizePath,
  TAbstractFile,
  TFile,
  TFolder,
  type Editor,
} from "obsidian";

import { VaultOperationCoordinator, type VaultEventKind } from "./vault-operation-coordinator";
import { NodeMerge, type OpenMarkdownTarget } from "./node-merge";
import { deepEqual, readOrderingProperties } from "./node-merge-frontmatter";
import { CreatedNodeRecovery } from "./created-node-recovery";
import { matchesFolderExemption, matchesLeafNoteExemption } from "../core/exemptions";
import { FolderNodesError } from "../core/folder-nodes-error";
import { classifyFileIdentity, classifyFolderIdentity, type FileIdentity, type FolderIdentity } from "../core/identity";
import { analyzeFolderNodesSource, createNodeDocument, patchFolderNodesFrontmatter, type FolderNodesFrontmatterPatch } from "../core/frontmatter";
import { resolveLeafTarget } from "../core/leaf-target";
import { scanMigrationAsync, type VaultInventory } from "../core/migration";
import { compareChildren, materializeManualOrder, naturalOrder, planInsert, rankForNewChild } from "../core/ordering";
import { basename, childVaultPath, dirname, isCanonicalNodeNote, isDescendantPath, isSameVaultName, isSameVaultPath, nodeNotePath, normalizeVaultPath, sanitizeNewNodeName, sanitizeNodeName, validateFileName, vaultEntryPath } from "../core/paths";
import { insertionIndex, isGapVisible, type PlacementIntent, type PlacementPreview } from "../core/placement";
import {
  FOLDER_NODES_PROPERTY,
  ICON_PROPERTY,
  resolveFolderNodesProperties,
} from "../core/properties";
import type {
  ChildOrderRecord,
  FolderNodeHiddenState,
  FolderNodesSettings,
  MigrationScan,
  OrderPatch,
  PropertyHealthFinding,
  PropertyMigrationScan,
} from "../core/types";
import { editableVisualCandidates } from "../core/visual";

type Undo = () => Promise<void>;

interface FileChangeReceipt {
  readonly after: string;
  readonly before: string;
  readonly file: TFile;
  readonly path: string;
  readonly editor: OpenMarkdownTarget | null;
}

interface ChildOrderState {
  readonly mode: "natural" | "manual";
  readonly children: ChildOrderRecord[];
}

interface OrderSourceBinding {
  readonly file: TFile;
  path: string;
  readonly editor: OpenMarkdownTarget | null;
  readonly field: "order" | "rank";
  readonly allowMatchingEditors: boolean;
}

interface CurrentOrderState extends ChildOrderState {
  readonly parent: TFolder;
  readonly parentPath: string;
  readonly parentNote: TFile | null;
  readonly expectedChildren: TAbstractFile[];
  readonly excludedFolders: readonly TFolder[];
  readonly sources: Map<TFile, string>;
  readonly bindings: OrderSourceBinding[];
  readonly versions: ReadonlyMap<TFile, number>;
}

export interface VisualEditBinding {
  readonly folder: TFolder;
  readonly folderPath: string;
  readonly note: TFile;
  readonly notePath: string;
  readonly originalIcon: unknown;
  readonly iconPresent: boolean;
  readonly sourceFile?: { readonly file: TFile; readonly path: string };
}

export interface FileMoveBinding {
  readonly sourcePath: string;
  readonly target: TFolder;
}

export class NodeService {
  private canonicalFileCache: Map<string, TFile | null> | null = null;
  private readonly merge: NodeMerge;
  private readonly operations = new VaultOperationCoordinator();
  private readonly lifecycle = new AbortController();
  private readonly createdNodes = new CreatedNodeRecovery({
    assertFile: (file, path) => this.assertEntryIdentity(file, path, TFile),
    assertFolder: (folder, path) => this.assertEntryIdentity(folder, path, TFolder),
    canonicalFile: (path) => this.getCanonicalFile(path),
    currentEntry: (path) => this.app.vault.getAbstractFileByPath(path),
    trashFile: (file, path, content, assertOwned) => this.trashCreatedFile(file, path, content, assertOwned),
    trashFolder: (folder, path) => this.trashCreatedFolder(folder, path),
    withVerifiedContent: (file, path, content, write) => this.withUnchangedCreatedFile(file, path, content, async () => {
      for (const pane of this.findCreationOrderEditors(file, path)) {
        if (pane.currentSource() !== content) throw new FolderNodesError("source_node_changed");
      }
      await write();
    }),
  });

  public constructor(
    private readonly app: App,
    private readonly getSettings: () => FolderNodesSettings,
    private readonly getShowHiddenNodesThisSession: () => boolean = () => false,
    private readonly automaticWritesAllowed: () => boolean = () => true,
  ) {
    this.merge = new NodeMerge(app, {
      assertActive: () => this.assertActive(),
      assertEntryIdentity: (entry, path, kind) => this.assertEntryIdentity(entry, path, kind),
      assertAvailable: (path) => this.assertAvailable(path),
      childRecords: (path) => this.childRecords(path),
      getCanonicalFile: (path) => this.getCanonicalFile(path),
      requireCanonicalNote: (folder) => this.requireCanonicalNote(folder),
      isIgnoredPath: (path) => this.isIgnoredPath(path),
      moveEntry: (entry, from, to, parent, undos) => this.moveEntryWithUndo(entry, from, to, parent, undos),
      expectSourceTrash: (path) => this.expectEvent("delete", path, null, true),
      isRemoved: (entry, path) => this.isRemoved(entry, path),
      writeTarget: (file, path, update, undos) => this.applyTransactionalFileChange(file, path, update, undos, true),
      readRankSource: (file, path) => this.readCurrentOrderingSource(file, path, "merge"),
      isSameOpenMarkdownTarget: (target, file, path) => this.isSameOpenMarkdownTarget(target, file, path),
      applyRanks: (patches, undos, sources) => this.applyOrderPatches(patches, null, undos, sources),
      rollback: (undos, cause) => this.rollback(undos, cause),
    });
  }

  public dispose(): void {
    if (!this.lifecycle.signal.aborted) {
      this.lifecycle.abort(new Error("Folder Nodes service unloaded"));
    }
  }

  public rootNotePath(): string { return `${sanitizeNodeName(this.app.vault.getName())}.md`; }
  public notePathForFolder(folderPath: string): string {
    const normalized = normalizeVaultPath(folderPath);
    return normalized === "" ? this.rootNotePath() : nodeNotePath(normalized);
  }

  public getFolder(path: string): TFolder | null {
    const normalized = normalizeVaultPath(path);
    if (normalized === "") return this.app.vault.getRoot();
    const file = this.app.vault.getAbstractFileByPath(normalized);
    return file instanceof TFolder ? file : null;
  }

  public getFile(path: string): TFile | null {
    const file = this.app.vault.getAbstractFileByPath(normalizeVaultPath(path));
    return file instanceof TFile ? file : null;
  }

  /** Share lookups only during one synchronous graph read. Vault events between reads stay observable. */
  public withCanonicalFileCache<T>(read: () => T): T {
    if (this.canonicalFileCache !== null) return read();
    this.canonicalFileCache = new Map();
    try {
      return read();
    } finally {
      this.canonicalFileCache = null;
    }
  }

  public getCanonicalFile(folderPath: string): TFile | null {
    const cached = this.canonicalFileCache?.get(folderPath);
    if (cached !== undefined) return cached;
    const candidates = this.nodeNoteCandidates(folderPath);
    const note = candidates.length === 1 ? candidates[0] ?? null : null;
    this.canonicalFileCache?.set(folderPath, note);
    return note;
  }

  public captureVisualEdit(folder: TFolder): VisualEditBinding {
    this.assertActive();
    this.assertEntryIdentity(folder, folder.path, TFolder);
    const note = this.getCanonicalFile(folder.path);
    if (note === null) throw new Error(`Missing node note: ${folder.path}`);
    this.assertEntryIdentity(note, note.path, TFile);
    const frontmatter = this.app.metadataCache.getFileCache(note)?.frontmatter;
    return {
      folder, folderPath: folder.path, note, notePath: note.path,
      originalIcon: structuredClone(frontmatter?.[ICON_PROPERTY] as unknown),
      iconPresent: frontmatter !== undefined && Object.prototype.hasOwnProperty.call(frontmatter, ICON_PROPERTY),
    };
  }

  public writeVisual(binding: VisualEditBinding, values: readonly string[]): Promise<void> {
    const candidates = [...values];
    return this.exclusive(async () => {
      const assertCurrent = () => {
        this.assertActive();
        this.assertEntryIdentity(binding.folder, binding.folderPath, TFolder);
        this.assertEntryIdentity(binding.note, binding.notePath, TFile);
        if (binding.sourceFile !== undefined) this.assertEntryIdentity(binding.sourceFile.file, binding.sourceFile.path, TFile);
        if (this.getCanonicalFile(binding.folderPath) !== binding.note) {
          throw new Error(`Node Note changed before icon update: ${binding.notePath}`);
        }
      };
      assertCurrent();
      await this.app.fileManager.processFrontMatter(binding.note, (frontmatter: Record<string, unknown>) => {
        assertCurrent();
        if (Object.prototype.hasOwnProperty.call(frontmatter, ICON_PROPERTY) !== binding.iconPresent
          || !deepEqual(frontmatter[ICON_PROPERTY], binding.originalIcon)) {
          throw new Error(`Icon changed since the editor opened: ${binding.notePath}`);
        }
        if (candidates.length === 0) delete frontmatter[ICON_PROPERTY];
        else frontmatter[ICON_PROPERTY] = candidates.length === 1 ? candidates[0] : candidates;
      });
    });
  }

  public nodeNoteCandidates(folderPath: string): TFile[] {
    return this.canonicalFiles(folderPath);
  }

  public nodeNoteRole(file: TFile): "unique" | "conflict" | "none" {
    if (!this.isCanonicalNameMatch(file) || file.parent === null) return "none";
    const candidates = this.canonicalFiles(file.parent.path);
    if (candidates.length === 1 && candidates[0] === file) return "unique";
    return candidates.includes(file) ? "conflict" : "none";
  }

  public isCanonicalFile(file: TFile): boolean {
    return this.nodeNoteRole(file) === "unique";
  }

  public folderForFile(file: TFile | null): TFolder | null { return file?.parent ?? null; }

  public folderIdentity(folderPath: string): FolderIdentity {
    const folder = this.getFolder(folderPath);
    if (folder === null) return "ordinary";
    return classifyFolderIdentity(
      this.isIgnoredPath(folder.path),
      this.isIgnoredRootPath(folder.path),
      this.nodeNoteCandidates(folder.path).length,
    );
  }

  public fileIdentity(file: TFile): FileIdentity {
    const parent = file.parent;
    if (parent === null) return "ordinary";
    const counterpartPath = parent.path === "" ? file.basename : `${parent.path}/${file.basename}`;
    const counterpart = this.getFolder(counterpartPath);
    return classifyFileIdentity({
      canonicalRole: this.nodeNoteRole(file),
      counterpartNodeExists: counterpart !== null && this.getCanonicalFile(counterpart.path) !== null,
      parentUnmanaged: this.isIgnoredPath(parent.path),
      leafExempt: this.isLeafNoteExempt(file.path),
      markdown: file.extension.toLocaleLowerCase() === "md",
    });
  }

  public async openFolderNode(folderPath: string, newLeaf = false): Promise<void> {
    const note = this.getCanonicalFile(folderPath);
    if (note !== null) await this.app.workspace.getLeaf(newLeaf).openFile(note);
  }

  public isIgnoredPath(path: string): boolean {
    const settings = this.getSettings();
    return matchesFolderExemption(path, [...settings.ignoredFolders, this.app.vault.configDir], settings.ignoredFolderPrefixes);
  }

  public isIgnoredRootPath(path: string): boolean {
    const normalized = normalizeVaultPath(path);
    return normalized !== "" && this.isIgnoredPath(normalized) && !this.isIgnoredPath(dirname(normalized));
  }

  public hiddenState(path: string): FolderNodeHiddenState {
    const normalized = normalizeVaultPath(path);
    const unmanaged = this.isIgnoredPath(normalized);
    let current = normalized;
    while (current !== "") {
      const note = this.getCanonicalFile(current);
      const hidden = note !== null && this.propertiesForNote(note).hidden;
      if (hidden) return { explicit: current === normalized, sourcePath: current, unmanaged };
      current = dirname(current);
    }
    return { explicit: false, sourcePath: null, unmanaged };
  }

  public isNodeVisible(path: string): boolean {
    const state = this.hiddenState(path);
    return state.unmanaged
      || !this.getSettings().hiddenNodesEnabled
      || this.getShowHiddenNodesThisSession()
      || state.sourcePath === null;
  }

  public revealingHiddenNodes(): boolean {
    return this.getSettings().hiddenNodesEnabled && this.getShowHiddenNodesThisSession();
  }

  public setNodeHidden(folder: TFolder, hidden: boolean): Promise<void> {
    return this.exclusive(async () => {
      const path = normalizeVaultPath(folder.path);
      if (path === "") throw new FolderNodesError("root_cannot_hide", {}, "The Root Node cannot be hidden");
      if (this.isIgnoredPath(path)) throw new FolderNodesError("folder_unmanaged", { path }, `Folder is unmanaged: ${path}`);
      const note = this.requireCanonicalNote(folder);
      const undos: Undo[] = [];
      try {
        await this.patchFolderNodesTransactional(note, { hidden: hidden ? true : null }, undos);
      } catch (error) {
        await this.rollback(undos, error);
      }
    });
  }

  public isLeafNoteExempt(path: string): boolean {
    const settings = this.getSettings();
    return matchesLeafNoteExemption(path, settings.leafNoteExemptions, settings.leafNotePrefixes);
  }

  public consumeExpectedEvent(kind: VaultEventKind, newPath: string, oldPath: string | null = null): boolean {
    return this.operations.consume(kind, newPath, oldPath);
  }

  public createNode(parentPath: string, rawName: string, options: { alias?: string; body?: string } = {}, expectedParent?: TFolder): Promise<TFile> {
    const parent = expectedParent ?? this.getFolder(parentPath) ?? undefined;
    return this.exclusive(() => this.createNodeUnlocked(parentPath, rawName, options, parent));
  }

  public createNodePath(nodePath: string, options: { alias?: string; body?: string } = {}): Promise<TFile> {
    return this.exclusive(() => this.createNodePathUnlocked(nodePath, options));
  }

  public rollbackCreatedNode(note: TFile): Promise<void> {
    return this.operations.run(() => this.createdNodes.rollback(note));
  }

  public withUnchangedCreatedNode(note: TFile, write: () => Promise<void>): Promise<void> {
    return this.exclusive(() => this.createdNodes.withVerifiedContent(note, write));
  }

  public createMissingNodeNote(folder: TFolder): Promise<TFile> {
    return this.exclusive(() => this.createMissingNodeNoteUnlocked(folder));
  }

  private async createMissingNodeNoteUnlocked(folder: TFolder): Promise<TFile> {
    const folderPath = folder.path;
    if (this.isIgnoredPath(folderPath)) throw new FolderNodesError("folder_unmanaged", { path: folderPath }, `Folder is unmanaged: ${folderPath}`);
    this.assertEntryIdentity(folder, folderPath, TFolder);
    const existing = this.repairNoteOwner(folder);
    if (existing !== null) return existing;
    const notePath = this.notePathForFolder(folderPath);
    await this.assertAvailable(notePath);
    this.assertActive();
    this.assertEntryIdentity(folder, folderPath, TFolder);
    const current = this.repairNoteOwner(folder);
    if (current !== null) return current;
    this.expectEvent("create", notePath);
    return this.app.vault.create(notePath, "");
  }

  public completeFolder(folder: TFolder): Promise<TFile> {
    return this.exclusive(async () => {
      if (this.isIgnoredPath(folder.path)) throw new FolderNodesError("folder_unmanaged", { path: folder.path }, `Folder is unmanaged: ${folder.path}`);
      this.assertEntryIdentity(folder, folder.path, TFolder);
      const existing = this.repairNoteOwner(folder);
      if (existing !== null) return existing;
      const candidates = folder.parent?.children.filter((entry): entry is TFile =>
        entry instanceof TFile && entry.extension.toLowerCase() === "md" &&
        isSameVaultName(entry.basename, folder.name) && !this.isLeafNoteExempt(entry.path) && !this.isCanonicalNameMatch(entry)) ?? [];
      const exact = candidates.filter((entry) => entry.basename === folder.name);
      const matching = exact.length > 0 ? exact : candidates;
      if (matching.length > 1) throw new Error(`Multiple leaf Markdown candidates for folder: ${folder.path}`);
      const candidate = matching[0];
      return candidate === undefined ? this.createMissingNodeNoteUnlocked(folder) : this.convertLeafNoteUnlocked(candidate, folder);
    });
  }

  public convertLeafNote(file: TFile): Promise<TFile> { return this.exclusive(() => this.convertLeafNoteUnlocked(file)); }

  public useAsNodeNote(folder: TFolder, file: TFile): Promise<TFile> {
    return this.exclusive(async () => {
      if (file.parent !== folder) throw new Error("The note is not inside the selected folder");
      if (file.extension.toLowerCase() !== "md") throw new Error(`Not a Markdown note: ${file.path}`);
      const folderPath = folder.path;
      const originalPath = file.path;
      if (this.isIgnoredPath(folderPath)) throw new FolderNodesError("folder_unmanaged", { path: folderPath }, `Folder is unmanaged: ${folderPath}`);
      this.assertEntryIdentity(folder, folderPath, TFolder);
      this.assertEntryIdentity(file, originalPath, TFile);
      if (this.isCanonicalNameMatch(file)) return this.requireCanonicalNote(folder);
      this.assertMissingCanonicalNote(folder);
      const notePath = this.notePathForFolder(folderPath);
      await this.assertAvailable(notePath);
      this.assertActive();
      this.assertEntryIdentity(folder, folderPath, TFolder);
      this.assertEntryIdentity(file, originalPath, TFile);
      this.assertMissingCanonicalNote(folder);
      this.expectEvent("rename", notePath, originalPath);
      await this.app.fileManager.renameFile(file, notePath);
      this.assertEntryIdentity(file, notePath, TFile);
      return file;
    });
  }

  public renameNode(folder: TFolder, rawName: string): Promise<TFolder> {
    const sourcePath = normalizeVaultPath(folder.path);
    return this.exclusive(async () => {
      this.assertEntryIdentity(folder, sourcePath, TFolder);
      if (this.isIgnoredPath(folder.path)) throw new FolderNodesError("folder_unmanaged", { path: folder.path }, `Folder is unmanaged: ${folder.path}`);
      if (sourcePath === "") throw new FolderNodesError("root_cannot_rename", {}, "The Root Node cannot be renamed");
      const noteCandidates = this.canonicalFiles(sourcePath);
      if (noteCandidates.length > 1) throw new FolderNodesError("multiple_canonical_notes", { path: sourcePath }, `Multiple canonical Node Notes: ${sourcePath}`);
      const note = noteCandidates[0] ?? null;
      const sourceNotePath = note?.path ?? null;
      const oldName = folder.name;
      if (rawName === oldName) return folder;
      const name = sanitizeNodeName(rawName) === oldName ? oldName : sanitizeNewNodeName(rawName);
      if (name === oldName) return folder;
      const parentPath = normalizeVaultPath(folder.parent?.path ?? "");
      const nextPath = childVaultPath(parentPath, name);
      const nextNotePath = `${nextPath}/${name}.md`;
      const conflictingNoteBeforeMove = `${sourcePath}/${name}.md`;
      await this.assertAvailable(nextPath, folder);
      if (note !== null && sourceNotePath !== null && conflictingNoteBeforeMove !== sourceNotePath) {
        await this.assertAvailable(conflictingNoteBeforeMove, note);
      }
      this.assertEntryIdentity(folder, sourcePath, TFolder);
      if (note !== null && sourceNotePath !== null) {
        this.assertEntryIdentity(note, sourceNotePath, TFile);
        if (note.parent !== folder) throw new Error(`Node Note source changed during operation: ${sourceNotePath}`);
      }

      const undos: Undo[] = [];
      try {
        this.assertActive();
        this.expectEvent("rename", nextPath, sourcePath, true);
        await this.app.fileManager.renameFile(folder, nextPath);
        undos.push(async () => {
          this.assertEntryIdentity(folder, nextPath, TFolder);
          this.expectEvent("rename", sourcePath, nextPath, true);
          await this.app.fileManager.renameFile(folder, sourcePath);
        });
        if (note === null || sourceNotePath === null) {
          this.assertEntryIdentity(folder, nextPath, TFolder);
          return folder;
        }
        const oldNoteAtNewLocation = note;
        // A canonical note can differ in case or Unicode spelling from its
        // folder. Moving the folder preserves the actual file name first.
        const movedNotePath = `${nextPath}${sourceNotePath.slice(sourcePath.length)}`;
        this.assertEntryIdentity(oldNoteAtNewLocation, movedNotePath, TFile);
        const oldNotePathAtNewLocation = oldNoteAtNewLocation.path;
        this.assertActive();
        if (oldNotePathAtNewLocation !== nextNotePath) {
          this.expectEvent("rename", nextNotePath, oldNotePathAtNewLocation);
          await this.app.fileManager.renameFile(oldNoteAtNewLocation, nextNotePath);
          undos.push(async () => {
            this.assertEntryIdentity(oldNoteAtNewLocation, nextNotePath, TFile);
            this.expectEvent("rename", oldNotePathAtNewLocation, nextNotePath);
            await this.app.fileManager.renameFile(oldNoteAtNewLocation, oldNotePathAtNewLocation);
          });
        }
        this.assertEntryIdentity(folder, nextPath, TFolder);
        this.assertEntryIdentity(oldNoteAtNewLocation, nextNotePath, TFile);
        return folder;
      } catch (error) {
        return this.rollback(undos, error);
      }
    });
  }

  public moveNode(folder: TFolder, targetParentPath: string): Promise<TFolder> {
    return this.placeNode(folder, { kind: "move-into", parentPath: targetParentPath });
  }

  public previewPlacement(sourcePath: string, intent: PlacementIntent): PlacementPreview {
    const source = this.getFolder(sourcePath);
    if (source === null) return { kind: "blocked", reason: `Unknown source node: ${sourcePath}` };
    try {
      const parentPath = normalizeVaultPath(intent.kind === "move-into" ? intent.parentPath : intent.gap.parentPath);
      const resolved = this.resolvePlacement(source, intent, { mode: this.sortMode(parentPath), children: this.children(parentPath) });
      return resolved === null ? { kind: "noop" } : { kind: "ready", intent: resolved.intent };
    } catch (error) {
      return { kind: "blocked", reason: error instanceof Error ? error.message : String(error) };
    }
  }

  public placeNode(folder: TFolder, intent: PlacementIntent, stillAllowed?: () => boolean): Promise<TFolder> {
    const sourcePath = folder.path;
    const targetPath = normalizeVaultPath(intent.kind === "move-into" ? intent.parentPath : intent.gap.parentPath);
    const target = this.getFolder(targetPath);
    return this.exclusive(() => {
      this.assertEntryIdentity(folder, sourcePath, TFolder);
      if (target === null) throw new FolderNodesError("target_folder_unknown", { path: targetPath }, `Unknown target folder: ${targetPath}`);
      this.assertEntryIdentity(target, targetPath, TFolder);
      if (stillAllowed?.() === false) throw new Error("The insertion position is stale; retry the drag");
      return this.placeNodeUnlocked(folder, intent, stillAllowed);
    });
  }

  public setChildOrderMode(parentPath: string, mode: "natural" | "manual"): Promise<void> {
    return this.exclusive(async () => {
      parentPath = normalizeVaultPath(parentPath);
      const undos: Undo[] = [];
      try {
        await this.withCurrentOrder(parentPath, [], async (state) => {
          if (state.mode === mode) return;
          const parentNote = state.parentNote;
          if (parentNote === null) throw new FolderNodesError("complete_parent_required", {}, "A complete parent Node is required to change child ordering");
          const receipt = await this.patchFolderNodesTransactional(parentNote, { order: mode === "manual" ? "manual" : null }, undos, state.sources.get(parentNote), true);
          if (receipt !== null) state.sources.set(parentNote, receipt.after);
          if (mode === "manual") {
            await this.applyOrderPatches(materializeManualOrder(naturalOrder(state.children)).patches, null, undos, state.sources, true);
          }
        }, mode === "manual" ? "always" : "none");
      } catch (error) {
        await this.rollback(undos, error);
      }
    });
  }

  public async deleteNode(folder: TFolder, sourcePath = folder.path): Promise<void> {
    this.assertEntryIdentity(folder, sourcePath, TFolder);
    return this.exclusive(async () => {
      this.assertEntryIdentity(folder, sourcePath, TFolder);
      if (this.isIgnoredPath(folder.path)) throw new FolderNodesError("folder_unmanaged", { path: folder.path }, `Folder is unmanaged: ${folder.path}`);
      if (normalizeVaultPath(folder.path) === "") throw new FolderNodesError("root_cannot_delete", {}, "The Root Node cannot be deleted");
      this.assertActive();
      this.expectEvent("delete", folder.path, null, true);
      await this.app.fileManager.trashFile(folder);
    });
  }

  public moveFile(file: TFile, targetFolderPath: string, binding?: FileMoveBinding): Promise<void> {
    const sourcePath = binding?.sourcePath ?? file.path;
    const normalizedTarget = normalizeVaultPath(targetFolderPath);
    const target = binding?.target ?? this.getFolder(normalizedTarget);
    const assertTarget = () => {
      if (target === null) throw new Error(`Unknown target folder: ${targetFolderPath}`);
      this.assertEntryIdentity(target, normalizedTarget, TFolder);
    };
    return this.exclusive(async () => {
      this.assertEntryIdentity(file, sourcePath, TFile);
      assertTarget();
      const nextPath = childVaultPath(normalizedTarget, file.name);
      if (nextPath === sourcePath) return;
      await this.assertAvailable(nextPath, file);
      this.assertEntryIdentity(file, sourcePath, TFile);
      assertTarget();
      this.assertActive();
      this.expectEvent("rename", nextPath, sourcePath);
      await this.app.fileManager.renameFile(file, nextPath);
    });
  }

  public renameFile(file: TFile, rawName: string): Promise<void> {
    const sourcePath = file.path;
    return this.exclusive(async () => {
      this.assertEntryIdentity(file, sourcePath, TFile);
      if (rawName === file.name) return;
      const name = normalizePath(validateFileName(rawName));
      const parentPath = normalizeVaultPath(file.parent?.path ?? "");
      const nextPath = childVaultPath(parentPath, name);
      if (nextPath === sourcePath) return;
      await this.assertAvailable(nextPath, file);
      this.assertEntryIdentity(file, sourcePath, TFile);
      this.assertActive();
      this.expectEvent("rename", nextPath, sourcePath);
      await this.app.fileManager.renameFile(file, nextPath);
    });
  }

  public async deleteFile(file: TFile, sourcePath = file.path): Promise<void> {
    this.assertEntryIdentity(file, sourcePath, TFile);
    return this.exclusive(async () => {
      this.assertEntryIdentity(file, sourcePath, TFile);
      this.assertActive();
      this.expectEvent("delete", file.path);
      await this.app.fileManager.trashFile(file);
    });
  }

  public mergeNode(source: TFolder, target: TFolder): Promise<void> {
    const sourcePath = source.path;
    const targetPath = target.path;
    return this.exclusive(() => {
      this.assertEntryIdentity(source, sourcePath, TFolder);
      this.assertEntryIdentity(target, targetPath, TFolder);
      return this.merge.run(source, target);
    });
  }

  public inventory(): VaultInventory {
    const folders: string[] = [];
    const markdown: string[] = [];
    const files: string[] = [];
    for (const file of this.app.vault.getAllLoadedFiles()) {
      if (file.path === this.app.vault.configDir || file.path.startsWith(`${this.app.vault.configDir}/`)) continue;
      if (file instanceof TFolder && normalizeVaultPath(file.path) !== "") folders.push(normalizeVaultPath(file.path));
      if (file instanceof TFile) {
        files.push(file.path);
        if (file.extension.toLocaleLowerCase() === "md") markdown.push(file.path);
      }
    }
    return { files, folders, markdown, rootNotePath: this.rootNotePath(), configDir: this.app.vault.configDir };
  }

  public async scanAsync(onProgress?: (completed: number, total: number) => void, externalSignal?: AbortSignal): Promise<MigrationScan> {
    const signal = externalSignal === undefined ? this.lifecycle.signal : AbortSignal.any([this.lifecycle.signal, externalSignal]);
    throwIfAborted(signal);
    const result = await scanMigrationAsync(this.inventory(), {
      folders: this.getSettings().ignoredFolders,
      folderPrefixes: this.getSettings().ignoredFolderPrefixes,
      leafMarkdown: this.getSettings().leafNoteExemptions,
      leafMarkdownPrefixes: this.getSettings().leafNotePrefixes,
    }, onProgress, signal);
    throwIfAborted(signal);
    return result;
  }

  public migrate(expected: MigrationScan, onStep?: (completed: number, total: number) => void): Promise<void> {
    const signal = this.lifecycle.signal;
    return this.exclusive(async () => {
      throwIfAborted(signal);
      const current = await this.scanAsync();
      if (scanSignature(current) !== scanSignature(expected)) throw new Error("The Vault changed after preview. Review the structure again before applying changes.");
      await this.migrateUnlocked(current, signal, onStep);
    });
  }

  public async scanPropertiesAsync(
    onProgress?: (completed: number, total: number) => void,
    externalSignal?: AbortSignal,
  ): Promise<PropertyMigrationScan> {
    const signal = externalSignal === undefined ? this.lifecycle.signal : AbortSignal.any([this.lifecycle.signal, externalSignal]);
    const files = this.app.vault.getMarkdownFiles();
    const changes: PropertyMigrationScan["changes"] = [];
    const conflicts: PropertyHealthFinding[] = [];
    const nonCanonical: PropertyHealthFinding[] = [];
    const invalidIcons: PropertyHealthFinding[] = [];
    let canonicalPropertyNotes = 0;
    let legacyPropertyNotes = 0;
    let redundantLegacyNotes = 0;
    for (const [index, file] of files.entries()) {
      throwIfAborted(signal);
      const source = await this.readPropertyScanSource(file);
      if (source === null) {
        conflicts.push({ path: file.path, messages: ["Open tabs contain different Markdown. Reconcile them and scan again."] });
      } else {
        const analysis = analyzeFolderNodesSource(source);
        const resolution = resolveFolderNodesProperties(analysis.frontmatter, analysis.issues);
        const hasFolderNodesData = resolution.canonicalPresent
          || resolution.legacyKeysPresent.length > 0
          || analysis.issues.length > 0;
        if (resolution.canonicalPresent) canonicalPropertyNotes += 1;
        if (resolution.legacyKeysPresent.length > 0) legacyPropertyNotes += 1;
        if (resolution.redundantLegacyKeys.length > 0) redundantLegacyNotes += 1;

        if (hasFolderNodesData && !this.isCanonicalFile(file)) {
          nonCanonical.push({
            path: file.path,
            messages: [
              "Folder Nodes properties are only migrated on canonical Node Notes",
              ...resolution.issues.map(({ message }) => message),
            ],
          });
        } else if (resolution.issues.length > 0) {
          conflicts.push({ path: file.path, messages: resolution.issues.map(({ message }) => message) });
        } else if (resolution.legacyKeysPresent.length > 0) {
          changes.push({
            path: file.path,
            sourceFingerprint: sourceFingerprint(source),
            summary: `${resolution.legacyKeysPresent.join(", ")} → ${FOLDER_NODES_PROPERTY}`,
          });
        }
      }

      const rawIcon: unknown = this.app.metadataCache.getFileCache(file)?.frontmatter?.[ICON_PROPERTY];
      if (rawIcon !== undefined && editableVisualCandidates(rawIcon) === null) {
        invalidIcons.push({ path: file.path, messages: ["Unsupported icon property shape"] });
      }
      const completed = index + 1;
      if (completed % 128 === 0 || completed === files.length) {
        onProgress?.(completed, Math.max(1, files.length));
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
    }
    throwIfAborted(signal);
    return {
      scannedNotes: files.length,
      canonicalPropertyNotes,
      legacyPropertyNotes,
      redundantLegacyNotes,
      changes: changes.sort(comparePaths),
      conflicts: conflicts.sort(comparePaths),
      nonCanonical: nonCanonical.sort(comparePaths),
      invalidIcons: invalidIcons.sort(comparePaths),
    };
  }

  public migrateProperties(
    expected: PropertyMigrationScan,
    onStep?: (completed: number, total: number) => void,
    externalSignal?: AbortSignal,
  ): Promise<void> {
    const signal = externalSignal === undefined ? this.lifecycle.signal : AbortSignal.any([this.lifecycle.signal, externalSignal]);
    return this.exclusive(async () => {
      throwIfAborted(signal);
      const current = await this.scanPropertiesAsync(undefined, signal);
      if (propertyScanSignature(current) !== propertyScanSignature(expected)) {
        throw new Error("The Vault changed after preview. Review Folder Nodes properties again before applying changes.");
      }
      if (current.conflicts.length > 0) {
        throw new Error(`Property migration contains blocking conflicts: ${current.conflicts[0]?.messages[0] ?? "unknown conflict"}`);
      }
      const undos: Undo[] = [];
      try {
        for (const [index, change] of current.changes.entries()) {
          throwIfAborted(signal);
          const file = this.getFile(change.path);
          if (file === null || !this.isCanonicalFile(file)) throw new Error(`Property migration target changed: ${change.path}`);
          await this.applyTransactionalFileChange(file, change.path, (source) => {
            if (sourceFingerprint(source) !== change.sourceFingerprint) {
              throw new Error(`Property migration target changed after preview: ${change.path}`);
            }
            return patchFolderNodesFrontmatter(source, { migrateLegacy: true });
          }, undos);
          onStep?.(index + 1, current.changes.length);
          throwIfAborted(signal);
        }
        const post = await this.scanPropertiesAsync(undefined, signal);
        const changedPaths = new Set(current.changes.map(({ path }) => path));
        if (post.changes.some(({ path }) => changedPaths.has(path)) || post.conflicts.some(({ path }) => changedPaths.has(path))) {
          throw new Error("Folder Nodes property validation failed after migration");
        }
      } catch (error) {
        await this.rollback(undos, error);
      }
    });
  }

  public children(parentPath: string): ChildOrderRecord[] {
    parentPath = normalizeVaultPath(parentPath);
    const records = this.childRecords(parentPath);
    return this.sortMode(parentPath) === "manual" ? records.sort(compareChildren) : naturalOrder(records);
  }

  public sortMode(parentPath: string): "natural" | "manual" {
    const note = this.getCanonicalFile(parentPath);
    return note !== null && this.propertiesForNote(note).order === "manual" ? "manual" : "natural";
  }

  public canReorder(folder: TFolder, delta: -1 | 1): boolean {
    const parentPath = normalizeVaultPath(folder.parent?.path ?? "");
    if (this.sortMode(parentPath) !== "manual" || !this.isNodeVisible(folder.path)) return false;
    const children = this.children(parentPath);
    const index = children.findIndex(({ childPath }) => childPath === folder.path);
    const target = index + delta;
    const adjacent = children[target];
    return index >= 0 && target >= 0 && target < children.length
      && adjacent !== undefined && this.isNodeVisible(adjacent.childPath);
  }

  public reorder(folder: TFolder, delta: -1 | 1): Promise<void> {
    return this.exclusive(async () => {
      const sourcePath = folder.path;
      const parentPath = normalizeVaultPath(folder.parent?.path ?? "");
      const undos: Undo[] = [];
      try {
        await this.withCurrentOrder(parentPath, [], async (state) => {
          this.assertEntryIdentity(folder, sourcePath, TFolder);
          if (state.mode !== "manual") throw new Error("Enable manual child ordering before reordering nodes");
          if (!this.isNodeVisible(folder.path)) return;
          const index = state.children.findIndex(({ childPath }) => childPath === folder.path);
          const target = index + delta;
          const adjacent = state.children[target];
          if (index < 0 || target < 0 || target >= state.children.length
            || adjacent === undefined || !this.isNodeVisible(adjacent.childPath)) return;
          const siblings = state.children.filter(({ childPath }) => childPath !== folder.path);
          await this.placeNodeWithOrder(folder, {
            kind: "insert",
            gap: {
              parentPath,
              previousSiblingPath: siblings[target - 1]?.childPath ?? null,
              nextSiblingPath: siblings[target]?.childPath ?? null,
            },
          }, state, undos);
        });
      } catch (error) { await this.rollback(undos, error); }
    });
  }

  public reconcileRenamed(entry: TAbstractFile, oldPath: string): Promise<void> {
    return this.exclusive(async () => {
      if (!this.automaticWritesAllowed()) return;
      const oldRoot = dirname(oldPath) === "" && isSameVaultName(basename(oldPath), this.rootNotePath());
      const oldCanonical = oldRoot || isCanonicalNodeNote(oldPath);
      const entryScope = entry instanceof TFolder ? entry.path : dirname(entry.path);
      const oldScope = entry instanceof TFolder ? oldPath : dirname(oldPath);
      if (this.isIgnoredPath(entryScope)) return;
      if (entry instanceof TFolder) {
        if (this.isIgnoredPath(oldScope)) return;
        const oldParentPath = dirname(oldPath);
        const parentPath = dirname(entry.path);
        const oldParent = oldParentPath === "" ? this.app.vault.getRoot() : this.app.vault.getAbstractFileByPath(oldParentPath);
        // A spelling-only rename of an ancestor can also change a descendant's reported path.
        const parentChanged = oldParentPath !== parentPath
          && (oldParent instanceof TFolder ? oldParent !== entry.parent : !isSameVaultPath(oldParentPath, parentPath));
        const canonicalPath = nodeNotePath(entry.path);
        const previousName = basename(oldPath);
        const candidates = [...new Set([
          ...this.canonicalFiles(entry.path),
          ...entry.children.filter((child): child is TFile =>
            child instanceof TFile && child.extension.toLocaleLowerCase() === "md" && isSameVaultName(child.basename, previousName)),
        ])];
        if (candidates.length > 1) throw new Error(`Folder rename conflict: multiple canonical notes exist in ${entry.path}`);
        const candidate = candidates[0];
        if (candidate !== undefined && candidate.path !== canonicalPath) {
          const folderPath = entry.path;
          const candidatePath = candidate.path;
          await this.assertAvailable(canonicalPath, candidate);
          this.assertActive();
          if (!this.automaticWritesAllowed()) return;
          this.assertEntryIdentity(entry, folderPath, TFolder);
          this.assertEntryIdentity(candidate, candidatePath, TFile);
          if (candidate.parent !== entry) throw new Error(`Node Note source changed during operation: ${candidatePath}`);
          this.expectEvent("rename", canonicalPath, candidatePath);
          await this.app.fileManager.renameFile(candidate, canonicalPath);
        }
        const canonical = this.getCanonicalFile(entry.path);
        if (parentChanged && canonical !== null && this.automaticWritesAllowed()) {
          const undos: Undo[] = [];
          try {
            await this.appendRankIfManual(dirname(entry.path), canonical, undos);
          } catch (error) {
            await this.rollback(undos, error);
          }
        }
        return;
      }
      if (entry instanceof TFile && oldRoot) return;
      if (entry instanceof TFile && oldCanonical && dirname(entry.path) === dirname(oldPath) && !isCanonicalNodeNote(entry.path)) {
        if (entry.parent !== null) await this.renameNodeUnlockedFromRenamedNote(entry.parent, entry);
      }
    });
  }

  private resolvePlacement(folder: TFolder, intent: PlacementIntent, state: ChildOrderState): {
    intent: PlacementIntent;
    parentPath: string;
    targetIndex: number | null;
    siblings: ChildOrderRecord[];
  } | null {
    const sourcePath = normalizeVaultPath(folder.path);
    if (sourcePath === "") throw new FolderNodesError("root_cannot_move", {}, "The Root Node cannot be moved");
    if (this.getFolder(sourcePath) !== folder) throw new FolderNodesError("source_node_changed", {}, "The source node changed; retry the drag");
    if (this.isIgnoredPath(sourcePath)) throw new FolderNodesError("folder_unmanaged", { path: sourcePath }, "An unmanaged folder cannot be placed as a Folder Node");
    this.requireCanonicalNote(folder);

    const parentPath = normalizeVaultPath(intent.kind === "move-into" ? intent.parentPath : intent.gap.parentPath);
    if (this.isIgnoredPath(parentPath)) throw new FolderNodesError("folder_unmanaged", { path: parentPath }, "An unmanaged folder cannot contain a placed Folder Node");
    if (parentPath === sourcePath || isDescendantPath(parentPath, sourcePath)) throw new Error("A node cannot be moved into itself or a descendant");
    const targetParent = parentPath === "" ? this.app.vault.getRoot() : this.getFolder(parentPath);
    if (targetParent === null) throw new FolderNodesError("target_folder_unknown", { path: parentPath }, `Unknown target folder: ${parentPath}`);
    if (parentPath !== "" && this.getCanonicalFile(parentPath) === null) throw new FolderNodesError("target_not_complete", { path: parentPath }, `Target is not a complete Folder Node: ${parentPath}`);

    const oldParentPath = normalizeVaultPath(folder.parent?.path ?? "");
    if (intent.kind === "move-into" && oldParentPath === parentPath) return null;

    if (oldParentPath !== parentPath) {
      const destination = childVaultPath(parentPath, folder.name);
      if (targetParent.children.some((entry) => isSameVaultName(entry.name, folder.name))) {
        throw new Error(`Path already exists: ${destination}`);
      }
    }

    const siblings = state.children.filter(({ childPath }) => childPath !== sourcePath);
    if (intent.kind === "move-into") {
      return { intent: { kind: "move-into", parentPath }, parentPath, targetIndex: state.mode === "manual" ? siblings.length : null, siblings };
    }

    if (state.mode !== "manual") throw new Error("Enable manual child ordering before placing a node at an exact position");
    const gap = {
      parentPath,
      previousSiblingPath: intent.gap.previousSiblingPath === null ? null : normalizeVaultPath(intent.gap.previousSiblingPath),
      nextSiblingPath: intent.gap.nextSiblingPath === null ? null : normalizeVaultPath(intent.gap.nextSiblingPath),
    };
    const targetIndex = insertionIndex(siblings.map(({ childPath }) => childPath), gap);
    if (targetIndex === null) throw new Error("The insertion position is stale; retry the drag");
    if (oldParentPath === parentPath) {
      const current = state.children.findIndex(({ childPath }) => childPath === sourcePath);
      if (current === targetIndex) return null;
    }
    return { intent: { kind: "insert", gap }, parentPath, targetIndex, siblings };
  }

  private async placeNodeUnlocked(folder: TFolder, intent: PlacementIntent, stillAllowed?: () => boolean): Promise<TFolder> {
    const parentPath = normalizeVaultPath(intent.kind === "move-into" ? intent.parentPath : intent.gap.parentPath);
    const sourcePath = folder.path;
    const note = this.requireCanonicalNote(folder);
    const sourceNotePath = note.path;
    const undos: Undo[] = [];
    try {
      return await this.withCurrentOrder(parentPath, [note], (state) => {
        this.assertEntryIdentity(folder, sourcePath, TFolder);
        this.assertEntryIdentity(note, sourceNotePath, TFile);
        return this.placeNodeWithOrder(folder, intent, state, undos, stillAllowed);
      });
    } catch (error) { return this.rollback(undos, error); }
  }

  private async placeNodeWithOrder(folder: TFolder, intent: PlacementIntent, state: CurrentOrderState, undos: Undo[], stillAllowed?: () => boolean): Promise<TFolder> {
    const recheckPlacement = (): void => {
      if (stillAllowed === undefined) return;
      if (!stillAllowed() || (intent.kind === "insert" && !isGapVisible(intent.gap, (path) => {
        if (!this.isNodeVisible(path)) return false;
        if (!this.getSettings().hiddenNodesEnabled || this.getShowHiddenNodesThisSession()) return true;
        // The order transaction already has the current text, even before the host refreshes metadata.
        const note = this.getCanonicalFile(path);
        const source = note === null ? undefined : state.sources.get(note);
        return note === null || source === undefined || !readOrderingProperties(source, note.path, "rank", "node").hidden;
      }))) throw new Error("The insertion position is stale; retry the drag");
    };
    const resolved = this.resolvePlacement(folder, intent, state);
    if (resolved === null) {
      recheckPlacement();
      return folder;
    }
    const { parentPath, siblings, targetIndex } = resolved;
    const sourcePath = normalizeVaultPath(folder.path);
    const sourceNote = this.requireCanonicalNote(folder);
    const sourceNotePath = sourceNote.path;
    const targetParent = parentPath === "" ? null : this.getFolder(parentPath);
    if (parentPath !== "" && targetParent === null) throw new Error(`Unknown target folder: ${parentPath}`);
    const oldParentPath = normalizeVaultPath(folder.parent?.path ?? "");
    const nextPath = childVaultPath(parentPath, folder.name);
    if (oldParentPath !== parentPath) await this.assertAvailable(nextPath);
    this.assertEntryIdentity(folder, sourcePath, TFolder);
    this.assertEntryIdentity(sourceNote, sourceNotePath, TFile);
    if (sourceNote.parent !== folder) throw new Error(`Node Note source changed during operation: ${sourceNotePath}`);
    if (targetParent !== null) this.assertEntryIdentity(targetParent, parentPath, TFolder);
    await this.assertCurrentOrderState(state);
    recheckPlacement();

    if (state.mode === "manual") {
      this.assertActive();
      const note = this.requireCanonicalNote(folder);
      const current = state.sources.get(note);
      if (current === undefined) throw new Error(`Ordering source changed: ${sourceNotePath}`);
      const moved: ChildOrderRecord = { basename: folder.name, childPath: sourcePath, order: readOrderingProperties(current, sourceNotePath, "rank", "node").rank };
      const plan = planInsert(siblings, moved, targetIndex ?? siblings.length);
      await this.applyOrderPatches(plan.patches, folder, undos, state.sources, true);
    }
    this.assertEntryIdentity(folder, sourcePath, TFolder);
    this.assertEntryIdentity(sourceNote, sourceNotePath, TFile);
    if (sourceNote.parent !== folder) throw new Error(`Node Note source changed during operation: ${sourceNotePath}`);
    if (targetParent !== null) this.assertEntryIdentity(targetParent, parentPath, TFolder);
    recheckPlacement();
    if (oldParentPath === parentPath) return folder;
    this.assertActive();
    await this.moveEntryWithUndo(folder, sourcePath, nextPath, state.parent, undos);
    this.assertEntryIdentity(sourceNote, nextPath + sourceNotePath.slice(sourcePath.length), TFile);
    if (sourceNote.parent !== folder || this.getCanonicalFile(nextPath) !== sourceNote) {
      throw new Error(`Moved node failed structural validation: ${nextPath}`);
    }
    state.expectedChildren.push(folder);
    for (const binding of state.bindings) {
      if (binding.file === sourceNote) binding.path = sourceNote.path;
    }
    return folder;
  }

  private async createNodeUnlocked(parentPath: string, rawName: string, options: { alias?: string; body?: string }, parent?: TFolder): Promise<TFile> {
    const undos: Undo[] = [];
    try { return await this.createNodeStepUnlocked(parentPath, rawName, options, undos, undefined, parent); }
    catch (error) { return this.rollback(undos, error); }
  }

  private async createNodePathUnlocked(nodePath: string, options: { alias?: string; body?: string }): Promise<TFile> {
    const normalized = normalizeVaultPath(nodePath);
    const parts = normalized.split("/").filter((part) => part !== "");
    if (parts.length === 0) throw new FolderNodesError("node_path_required", {}, "A Node path is required");
    const undos: Undo[] = [];
    let parentPath = "";
    let result: TFile | null = null;
    try {
      for (const [index, part] of parts.entries()) {
        this.assertActive();
        if (!this.automaticWritesAllowed()) throw new Error("Automatic node creation is unavailable while settings are read-only");
        const folderPath = childVaultPath(parentPath, part);
        if (this.isIgnoredPath(folderPath)) throw new FolderNodesError("folder_unmanaged", { path: folderPath }, `Folder is unmanaged: ${folderPath}`);
        const existing = this.app.vault.getAbstractFileByPath(folderPath);
        const isTarget = index === parts.length - 1;
        if (existing !== null) {
          if (!(existing instanceof TFolder)) throw new Error(`Path already exists: ${folderPath}`);
          if (isTarget) throw new Error(`Path already exists: ${folderPath}`);
          this.requireCanonicalNote(existing);
          parentPath = folderPath;
        } else {
          const name = sanitizeNewNodeName(part);
          if (name !== part.normalize("NFC")) throw new Error(`Node creation failed structural validation: ${normalized}`);
          result = await this.createNodeStepUnlocked(parentPath, name, isTarget ? options : {}, undos, this.automaticWritesAllowed);
          parentPath = dirname(result.path);
        }
      }
      if (result === null || result.path !== this.notePathForFolder(parentPath)) throw new Error(`Node creation failed structural validation: ${normalized}`);
      return result;
    } catch (error) { return this.rollback(undos, error); }
  }

  private async createNodeStepUnlocked(
    parentPath: string,
    rawName: string,
    options: { alias?: string; body?: string },
    undos: Undo[],
    stillAllowed?: () => boolean,
    expectedParent?: TFolder,
  ): Promise<TFile> {
    const normalizedParent = normalizeVaultPath(parentPath);
    if (this.isIgnoredPath(normalizedParent)) throw new FolderNodesError("folder_unmanaged", { path: normalizedParent }, `Folder is unmanaged: ${normalizedParent}`);
    const parent = expectedParent ?? this.getFolder(normalizedParent);
    if (parent === null) throw new Error(`Unknown parent folder: ${normalizedParent}`);
    this.assertEntryIdentity(parent, normalizedParent, TFolder);
    const name = sanitizeNewNodeName(rawName);
    this.assertChildFolderNameAllowed(normalizedParent, name);
    const folderPath = childVaultPath(normalizedParent, name);
    const notePath = `${folderPath}/${name}.md`;
    await this.assertAvailable(folderPath);
    await this.assertAvailable(notePath);
    this.assertEntryIdentity(parent, normalizedParent, TFolder);
    const { folder, note, content } = await this.withCurrentOrder(normalizedParent, [], async (state) => {
      const rank = state.mode === "manual" ? rankForNewChild(state.children) : null;
      const content = createNodeDocument(options.alias ?? null, options.body ?? "", rank);
      this.assertActive();
      if (stillAllowed?.() === false) throw new Error("Automatic node creation is unavailable while settings are read-only");
      this.expectEvent("create", folderPath);
      const folder = await this.app.vault.createFolder(folderPath);
      undos.push(() => this.trashCreatedFolder(folder, folderPath));
      state.expectedChildren.push(folder);
      await this.assertCurrentOrderState(state);
      this.assertEntryIdentity(folder, folderPath, TFolder);
      if (folder.parent !== state.parent || folder.children.length !== 0) {
        throw new Error(`Created folder changed before writing its note: ${folderPath}`);
      }
      this.assertActive();
      if (stillAllowed?.() === false) throw new Error("Automatic node creation is unavailable while settings are read-only");
      this.expectEvent("create", notePath);
      const note = await this.app.vault.create(notePath, content);
      undos.push(() => this.trashCreatedFile(note, notePath, content,
        () => { this.createdNodes.assertOwned(note, { folder, folderPath, notePath }); }));
      return { folder, note, content };
    }, "create");
    this.assertEntryIdentity(folder, folderPath, TFolder);
    this.assertEntryIdentity(note, notePath, TFile);
    if (note.parent !== folder || this.getCanonicalFile(folderPath) !== note) {
      throw new Error(`Created node changed before completion: ${folderPath}`);
    }
    this.createdNodes.set(note, { folder, folderPath, notePath, content });
    return note;
  }

  private async convertLeafNoteUnlocked(file: TFile, selectedFolder?: TFolder): Promise<TFile> {
    if (file.extension.toLowerCase() !== "md") throw new Error(`Not a Markdown note: ${file.path}`);
    const originalPath = file.path;
    this.assertEntryIdentity(file, originalPath, TFile);
    const parent = file.parent;
    if (parent === null) throw new Error(`The note has no parent folder: ${originalPath}`);
    if (this.isCanonicalNameMatch(file)) return this.requireCanonicalNote(parent);
    const parentPath = normalizeVaultPath(parent.path);
    const name = sanitizeNodeName(file.basename);
    this.assertChildFolderNameAllowed(parentPath, selectedFolder?.name ?? name);
    const occupyingFile = parent.children.find((entry) => entry instanceof TFile && isSameVaultName(entry.name, name));
    if (occupyingFile !== undefined) throw new Error(`Target folder path is occupied by a file: ${occupyingFile.path}`);
    const equivalents = parent.children.filter((entry): entry is TFolder => entry instanceof TFolder && isSameVaultName(entry.name, name));
    if (selectedFolder !== undefined && selectedFolder.name !== file.basename && equivalents.length > 1) {
      throw new Error(`Ambiguous folder for leaf Markdown: ${originalPath}`);
    }
    const target = selectedFolder === undefined
      ? resolveLeafTarget(originalPath, equivalents.map((entry) => entry.path))
      : { folderPath: selectedFolder.path, notePath: this.notePathForFolder(selectedFolder.path) };
    if (target === null) throw new Error(`Target folder differs in spelling: ${equivalents.map((entry) => entry.path).join(", ")}`);
    const { folderPath, notePath } = target;
    const folder = selectedFolder ?? equivalents.find((entry) => entry.path === folderPath);
    if (this.isIgnoredPath(folderPath)) throw new Error(`Target belongs to an unmanaged folder: ${folderPath}`);
    if (folder === undefined) await this.assertAvailable(folderPath);
    else this.assertMissingCanonicalNote(folder);
    await this.assertAvailable(notePath);
    const undos: Undo[] = [];
    try {
      let destination = folder;
      if (destination === undefined) {
        this.assertActive();
        this.expectEvent("create", folderPath);
        const createdFolder = await this.app.vault.createFolder(folderPath);
        undos.push(() => this.trashCreatedFolder(createdFolder, folderPath));
        destination = createdFolder;
      }
      this.assertActive();
      this.assertEntryIdentity(file, originalPath, TFile);
      this.assertEntryIdentity(destination, folderPath, TFolder);
      this.assertMissingCanonicalNote(destination);
      this.expectEvent("rename", notePath, originalPath);
      await this.app.fileManager.renameFile(file, notePath);
      undos.push(async () => {
        this.assertEntryIdentity(file, notePath, TFile);
        this.expectEvent("rename", originalPath, notePath);
        await this.app.fileManager.renameFile(file, originalPath);
      });
      this.assertEntryIdentity(file, notePath, TFile);
      await this.appendRankIfManual(parentPath, file, undos);
      return file;
    } catch (error) { return this.rollback(undos, error); }
  }

  private async renameNodeUnlockedFromRenamedNote(folder: TFolder, renamedNote: TFile): Promise<void> {
    this.assertActive();
    const name = sanitizeNodeName(renamedNote.basename);
    const sourcePath = normalizeVaultPath(folder.path);
    if (sourcePath === "") return;
    const renamedNotePath = renamedNote.path;
    const parentPath = normalizeVaultPath(folder.parent?.path ?? "");
    const nextPath = childVaultPath(parentPath, name);
    await this.assertAvailable(nextPath);
    this.assertActive();
    if (!this.automaticWritesAllowed()) return;
    this.assertEntryIdentity(folder, sourcePath, TFolder);
    this.assertEntryIdentity(renamedNote, renamedNotePath, TFile);
    if (renamedNote.parent !== folder) throw new Error(`Node Note source changed during operation: ${renamedNotePath}`);
    const undos: Undo[] = [];
    try {
      this.expectEvent("rename", nextPath, sourcePath, true);
      await this.app.fileManager.renameFile(folder, nextPath);
      undos.push(async () => {
        this.assertEntryIdentity(folder, nextPath, TFolder);
        this.expectEvent("rename", sourcePath, nextPath, true);
        await this.app.fileManager.renameFile(folder, sourcePath);
      });
      this.assertEntryIdentity(folder, nextPath, TFolder);
      this.assertEntryIdentity(renamedNote, nextPath + renamedNotePath.slice(sourcePath.length), TFile);
      if (this.getCanonicalFile(nextPath) !== renamedNote) throw new Error("Renamed node failed structural validation");
    } catch (error) {
      await this.rollback(undos, error);
    }
  }

  private async applyOrderPatches(
    patches: readonly OrderPatch[],
    movedFolder: TFolder | null,
    undos: Undo[],
    expectedSources?: Map<TFile, string>,
    allowOpen = false,
  ): Promise<void> {
    const movedPath = movedFolder === null ? null : normalizeVaultPath(movedFolder.path);
    for (const patch of patches) {
      this.assertActive();
      const note = movedPath !== null && patch.childPath === movedPath
        ? this.requireCanonicalNote(movedFolder!)
        : this.getCanonicalFile(patch.childPath);
      if (expectedSources !== undefined && (note === null || !expectedSources.has(note))) throw new Error(`Merge rank source changed: ${patch.childPath}`);
      const receipt = await this.patchFolderNodesTransactional(note, { rank: patch.nextOrder }, undos, note === null ? undefined : expectedSources?.get(note), allowOpen);
      if (receipt !== null) expectedSources?.set(receipt.file, receipt.after);
    }
  }

  private async withCurrentOrder<T>(
    parentPath: string,
    extraNotes: readonly TFile[],
    operation: (state: CurrentOrderState) => Promise<T>,
    ranks: "manual" | "always" | "none" | "create" = "manual",
  ): Promise<T> {
    const parent = parentPath === "" ? this.app.vault.getRoot() : this.getFolder(parentPath);
    if (parent === null) throw new FolderNodesError("target_folder_unknown", { path: parentPath }, `Unknown target folder: ${parentPath}`);
    const parentNote = this.getCanonicalFile(parentPath);
    const expectedChildren = [...parent.children];
    const children = this.childRecords(parentPath);
    const includedPaths = new Set(children.map(({ childPath }) => childPath));
    const excludedFolders = expectedChildren.filter((child): child is TFolder =>
      child instanceof TFolder && !includedPaths.has(child.path));
    const childNotes = children.map((child) => ({ child, note: this.getCanonicalFile(child.childPath) }));
    const sources = new Map<TFile, string>();
    const bindings: OrderSourceBinding[] = [];
    const versions = new Map<TFile, number>();
    const paths = new Map<TFile, string>();
    for (const note of [parentNote, ...childNotes.map(({ note }) => note), ...extraNotes]) {
      if (note !== null) {
        versions.set(note, 0);
        paths.set(note, note.path);
      }
    }
    const modification = this.app.vault.on("modify", (file) => {
      if (file instanceof TFile && versions.has(file)) versions.set(file, versions.get(file)! + 1);
    });
    try {
      const allowMatchingEditors = ranks === "create";
      const read = async (file: TFile, field: "order" | "rank") => {
        if (sources.has(file)) return;
        const path = paths.get(file)!;
        const snapshot = await this.readCurrentOrderingSource(file, path, allowMatchingEditors ? "create" : "ordering");
        sources.set(file, snapshot.source);
        bindings.push({ file, path, editor: snapshot.editor, field, allowMatchingEditors });
      };
      if (parentNote !== null) await read(parentNote, "order");
      const mode = parentNote !== null && readOrderingProperties(sources.get(parentNote)!, parentNote.path, "order", "node").order === "manual" ? "manual" : "natural";
      if (ranks === "always" || ranks !== "none" && mode === "manual") {
        for (const { child, note } of childNotes) {
          if (note === null) throw new Error(`Ordering source changed: ${child.childPath}`);
          await read(note, "rank");
          child.order = readOrderingProperties(sources.get(note)!, note.path, "rank", "node").rank;
        }
        for (const note of extraNotes) await read(note, "rank");
      }
      const state: CurrentOrderState = {
        parent, parentPath, parentNote, expectedChildren, excludedFolders, sources, bindings, versions, mode,
        children: mode === "manual" ? children.sort(compareChildren) : naturalOrder(children),
      };
      await this.assertCurrentOrderState(state);
      const result = await operation(state);
      await this.assertCurrentOrderState(state);
      return result;
    } finally {
      this.app.vault.offref(modification);
    }
  }

  private assertOrderBinding(binding: OrderSourceBinding, expected: string): void {
    const { editor, file, path } = binding;
    this.assertEntryIdentity(file, path, TFile);
    if (this.getCanonicalFile(dirname(path)) !== file) throw new Error(`Ordering source changed: ${path}`);
    if (binding.allowMatchingEditors) {
      const editors = this.findCreationOrderEditors(file, path);
      if (editor === null ? editors.length !== 0 : !editors.some((current) => sameMarkdownTarget(current, editor))) {
        throw new Error(`Ordering editor changed: ${path}`);
      }
      for (const current of editors) {
        this.assertOrderSource(binding, current.currentSource(), expected, !sameMarkdownTarget(current, editor));
      }
      return;
    }
    if (editor === null) this.assertOrderingNoteClosed(path);
    else {
      if (!this.isSameOpenMarkdownTarget(editor, file, path)) throw new Error(`Ordering editor changed: ${path}`);
      if (!editor.reading) this.assertOrderSource(binding, editor.currentSource(), expected);
    }
  }

  private assertOrderSource(binding: OrderSourceBinding, current: string, expected: string, peer = false): void {
    if (current === expected) return;
    const { path, field } = binding;
    if (readOrderingProperties(current, path, field, "node")[field] !== readOrderingProperties(expected, path, field, "node")[field]) {
      if (peer) throw new FolderNodesError("ordering_editor_conflict", { path });
      throw new Error(`Ordering source changed: ${path}`);
    }
  }

  private async assertCurrentOrderState(state: CurrentOrderState): Promise<void> {
    const { versions } = state;
    const checked = new Map<TFile, number>();
    // Recheck current ordering fields, including earlier dependencies changed
    // during a later read. Prose edits and host link rewrites remain intact.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      for (const binding of state.bindings) {
        const expected = state.sources.get(binding.file)!;
        this.assertOrderBinding(binding, expected);
        const version = versions.get(binding.file)!;
        const current = binding.editor === null || binding.editor.reading
          ? await this.app.vault.read(binding.file)
          : binding.editor.currentSource();
        this.assertOrderSource(binding, current, expected);
        // An editing buffer can lead the saved file at entry. An observed save
        // during creation must also agree, since another writer can bypass the editor.
        if (binding.allowMatchingEditors && binding.editor !== null && version !== 0) {
          this.assertOrderSource(binding, await this.app.vault.read(binding.file), expected);
        }
        state.sources.set(binding.file, current);
        checked.set(binding.file, version);
      }
      this.assertActive();
      this.assertEntryIdentity(state.parent, state.parentPath, TFolder);
      const currentChildren = new Set(state.parent.children);
      if (this.getCanonicalFile(state.parentPath) !== state.parentNote
        || state.parent.children.length !== state.expectedChildren.length
        || state.expectedChildren.some((child) => !currentChildren.has(child))
        || state.excludedFolders.some((folder) => !this.isIgnoredPath(folder.path) && this.getCanonicalFile(folder.path) !== null)) {
        throw new Error(`Ordering structure changed: ${state.parentPath}`);
      }
      for (const binding of state.bindings) this.assertOrderBinding(binding, state.sources.get(binding.file)!);
      if (state.bindings.every(({ file }) => versions.get(file) === checked.get(file))) return;
    }
    throw new Error("Ordering changes did not settle during validation");
  }

  private childRecords(parentPath: string): ChildOrderRecord[] {
    const parent = parentPath === "" ? this.app.vault.getRoot() : this.getFolder(parentPath);
    if (parent === null) return [];
    return parent.children.filter((child): child is TFolder => child instanceof TFolder && !this.isIgnoredPath(child.path) && this.getCanonicalFile(child.path) !== null).map((child) => ({
      basename: child.name,
      childPath: child.path,
      order: this.readRank(this.getCanonicalFile(child.path)),
    }));
  }

  private readRank(note: TFile | null): number | null {
    return note === null ? null : this.propertiesForNote(note).rank;
  }

  private async appendRankIfManual(parentPath: string, note: TFile, undos: Undo[]): Promise<void> {
    await this.withCurrentOrder(parentPath, [note], async (state) => {
      if (state.mode !== "manual") return;
      const movedPath = normalizeVaultPath(note.parent?.path ?? "");
      const siblings = state.children.filter(({ childPath }) => childPath !== movedPath);
      const moved: ChildOrderRecord = { basename: note.parent?.name ?? note.basename, childPath: movedPath,
        order: readOrderingProperties(state.sources.get(note)!, note.path, "rank", "node").rank };
      const plan = planInsert(siblings, moved, siblings.length);
      await this.applyOrderPatches(plan.patches, note.parent instanceof TFolder ? note.parent : null, undos, state.sources, true);
    });
  }

  private async migrateUnlocked(
    scan: MigrationScan,
    signal: AbortSignal,
    onStep?: (completed: number, total: number) => void,
  ): Promise<void> {
    if (scan.conflicts.length > 0) throw new Error(`Migration contains blocking conflicts: ${scan.conflicts[0]?.reason ?? "unknown conflict"}`);
    const total = scan.leafMoves.length + scan.missingNodeNotes.length;
    const undos: Undo[] = [];
    let completed = 0;
    const moves = scan.leafMoves.map(({ sourcePath, targetPath, existingFolder }) => {
      const note = this.getFile(sourcePath);
      if (note === null || note.parent === null) throw new Error(`Migration source disappeared: ${sourcePath}`);
      this.assertEntryIdentity(note, sourcePath, TFile);
      const parent = note.parent;
      this.assertEntryIdentity(parent, dirname(sourcePath), TFolder);
      const folderPath = dirname(targetPath);
      const folder = this.getFolder(folderPath);
      if ((folder !== null) !== existingFolder || (folder !== null && folder.parent !== parent)) throw new Error(`Migration target changed: ${targetPath}`);
      if (folder !== null) this.assertEntryIdentity(folder, folderPath, TFolder);
      return { note, path: sourcePath, targetNotePath: targetPath, parent, folderPath, folder };
    });
    const missing = scan.missingNodeNotes.map((folderPath) => {
      const folder = this.getFolder(folderPath);
      if (folder === null) throw new Error(`Migration folder disappeared: ${folderPath}`);
      this.assertEntryIdentity(folder, folderPath, TFolder);
      const notePath = this.notePathForFolder(folderPath);
      return { folder, folderPath, notePath };
    });
    try {
      for (const move of moves) {
        throwIfAborted(signal);
        const { path, note, parent, folderPath, targetNotePath } = move;
        let folder = move.folder;
        this.assertEntryIdentity(note, path, TFile);
        this.assertEntryIdentity(parent, dirname(path), TFolder);
        if (folder === null) {
          await this.assertAvailable(folderPath);
          throwIfAborted(signal);
          this.assertEntryIdentity(parent, dirname(path), TFolder);
          this.expectEvent("create", folderPath);
          const createdFolder = await this.app.vault.createFolder(folderPath);
          undos.push(() => this.trashCreatedFolder(createdFolder, folderPath));
          folder = createdFolder;
        }
        await this.assertAvailable(targetNotePath);
        throwIfAborted(signal);
        this.assertEntryIdentity(note, path, TFile);
        this.assertEntryIdentity(folder, folderPath, TFolder);
        this.assertMissingCanonicalNote(folder);
        if (folder.parent !== parent || note.parent !== parent) throw new Error(`Migration target changed: ${targetNotePath}`);
        this.expectEvent("rename", targetNotePath, path);
        await this.app.fileManager.renameFile(note, targetNotePath);
        undos.push(async () => {
          this.assertEntryIdentity(note, targetNotePath, TFile);
          this.expectEvent("rename", path, targetNotePath);
          await this.app.fileManager.renameFile(note, path);
        });
        this.assertEntryIdentity(note, targetNotePath, TFile);
        if (note.parent !== folder) throw new Error(`Migration target changed: ${targetNotePath}`);
        throwIfAborted(signal);
        onStep?.(++completed, total);
        throwIfAborted(signal);
      }
      for (const { folder, folderPath, notePath } of missing) {
        throwIfAborted(signal);
        this.assertEntryIdentity(folder, folderPath, TFolder);
        if (this.getFile(notePath) === null) {
          await this.assertAvailable(notePath);
          throwIfAborted(signal);
          this.assertEntryIdentity(folder, folderPath, TFolder);
          this.assertMissingCanonicalNote(folder);
          this.expectEvent("create", notePath);
          const created = await this.app.vault.create(notePath, "");
          undos.push(() => this.trashCreatedFile(created, notePath, ""));
          this.assertEntryIdentity(created, notePath, TFile);
          if (created.parent !== folder) throw new Error(`Migration target changed: ${notePath}`);
          throwIfAborted(signal);
        }
        onStep?.(++completed, total);
        throwIfAborted(signal);
      }
      throwIfAborted(signal);
      const post = await this.scanAsync();
      for (const { note, targetNotePath } of moves) this.assertEntryIdentity(note, targetNotePath, TFile);
      if (post.conflicts.length > 0 || post.leafMoves.length > 0 || post.missingNodeNotes.length > 0) throw new Error("Structural validation failed after bulk organization");
    } catch (error) { await this.rollback(undos, error); }
  }

  private uniqueCanonicalNote(folder: TFolder): TFile | null {
    const candidates = this.canonicalFiles(folder.path);
    if (candidates.length > 1) throw new FolderNodesError("multiple_canonical_notes", { path: folder.path }, `Multiple canonical Node Notes: ${folder.path}`);
    return candidates[0] ?? null;
  }

  private assertChildFolderNameAllowed(parentPath: string, name: string): void {
    const notePath = this.notePathForFolder(parentPath);
    if (isSameVaultName(name, basename(notePath))) throw new Error(`Target folder path is required for a Node Note: ${notePath}`);
  }

  private repairNoteOwner(folder: TFolder): TFile | null {
    const owner = this.uniqueCanonicalNote(folder);
    if (owner !== null) return owner;
    const wanted = basename(this.notePathForFolder(folder.path));
    const occupant = folder.children.find((child) => child instanceof TFolder && isSameVaultName(child.name, wanted));
    if (occupant !== undefined) throw new Error(`Node Note path is occupied by a folder: ${occupant.path}`);
    return null;
  }

  private assertMissingCanonicalNote(folder: TFolder): void {
    const existing = this.repairNoteOwner(folder);
    if (existing !== null) throw new Error(`Node Note already exists: ${existing.path}`);
  }

  private requireCanonicalNote(folder: TFolder): TFile {
    const note = this.uniqueCanonicalNote(folder);
    if (note === null) throw new Error(`Missing canonical Node Note: ${folder.path}`);
    return note;
  }

  private canonicalFiles(folderPath: string): TFile[] {
    const folder = this.getFolder(folderPath);
    if (folder === null) return [];
    return folder.children.filter((entry): entry is TFile => entry instanceof TFile && this.isCanonicalNameMatch(entry));
  }

  private isCanonicalNameMatch(file: TFile): boolean {
    if (file.extension.toLocaleLowerCase() !== "md" || file.parent === null) return false;
    const expectedName = normalizeVaultPath(file.parent.path) === "" ? sanitizeNodeName(this.app.vault.getName()) : file.parent.name;
    return isSameVaultName(file.basename, expectedName);
  }

  private async assertAvailable(path: string, allowed: TAbstractFile | null = null): Promise<void> {
    const normalized = normalizeVaultPath(path);
    const cached = this.app.vault.getAbstractFileByPath(normalized);
    if (cached !== null && cached !== allowed) throw new Error(`Path already exists: ${normalized}`);
    if (cached?.path === normalized) return;
    const adapter = this.app.vault.adapter;
    if (cached === null && !await adapter.exists(normalized)) return;
    if (allowed !== null) {
      const sourcePath = allowed.path;
      const parentPath = dirname(normalized);
      if (dirname(sourcePath) === parentPath && isSameVaultName(basename(sourcePath), basename(normalized))
        && await adapter.exists(sourcePath, true) && !await adapter.exists(normalized, true)
        && allowed.path === sourcePath && this.app.vault.getAbstractFileByPath(sourcePath) === allowed
        && allowed.parent !== null && this.getFolder(parentPath) === allowed.parent) return;
    }
    throw new Error(`Path already exists: ${normalized}`);
  }

  private expectEvent(kind: VaultEventKind, newPath: string, oldPath: string | null = null, recursive = false): void {
    this.operations.expect(kind, newPath, oldPath, recursive);
  }

  private async moveEntryWithUndo(entry: TAbstractFile, from: string, to: string, targetParent: TFolder, undos: Undo[]): Promise<void> {
    const vault = this.app.vault;
    const kind = entry instanceof TFolder ? TFolder : TFile;
    const sourceParent = entry.parent;
    this.assertEntryIdentity(entry, from, kind);
    if (sourceParent === null) throw new Error(`Cannot move a Vault entry without its parent: ${from}`);
    const isAt = (path: string) => entry.path === path && vault.getAbstractFileByPath(path) === entry;
    const verify = async (path: string, previous: string, parent: TFolder) => {
      const [exists, previousExists] = await Promise.all([vault.adapter.exists(path, true), vault.adapter.exists(previous, true)]);
      const previousEntry = vault.getAbstractFileByPath(previous);
      this.assertEntryIdentity(parent, dirname(path), TFolder);
      if (!exists || !isAt(path) || entry.parent !== parent || !parent.children.includes(entry)
        || previousEntry === entry || (previousExists && previousEntry === null)) {
        throw new Error(`Vault did not confirm rename from ${previous} to ${path}`);
      }
    };
    this.assertEntryIdentity(targetParent, dirname(to), TFolder);
    if (vault.getAbstractFileByPath(to) !== null) throw new Error(`Path already exists: ${to}`);

    // FileManager can change the path before rejecting the rest of the rename.
    undos.push(async () => {
      if (!isAt(from)) {
        this.assertEntryIdentity(entry, to, kind);
        await this.assertAvailable(from);
        this.assertEntryIdentity(entry, to, kind);
        this.assertEntryIdentity(sourceParent, dirname(from), TFolder);
        if (vault.getAbstractFileByPath(from) !== null) throw new Error(`Path already exists: ${from}`);
        this.expectEvent("rename", from, to, entry instanceof TFolder);
        try {
          await this.app.fileManager.renameFile(entry, from);
        } catch (cause) {
          if (!isAt(from)) throw cause;
        }
      }
      await verify(from, to, sourceParent);
    });
    this.expectEvent("rename", to, from, entry instanceof TFolder);
    await this.app.fileManager.renameFile(entry, to);
    await verify(to, from, targetParent);
  }

  private propertiesForNote(file: TFile): ReturnType<typeof resolveFolderNodesProperties> {
    return resolveFolderNodesProperties(this.app.metadataCache.getFileCache(file)?.frontmatter);
  }

  private async patchFolderNodesTransactional(
    file: TFile | null,
    patch: FolderNodesFrontmatterPatch,
    undos: Undo[],
    expectedSource?: string,
    allowOpen = false,
  ): Promise<FileChangeReceipt | null> {
    this.assertActive();
    if (file === null) throw new Error(`Cannot update missing Node Note: ${FOLDER_NODES_PROPERTY}`);
    const path = file.path;
    const receipt = await this.applyTransactionalFileChange(
      file,
      path,
      (current) => {
        if (expectedSource !== undefined) {
          if (current !== expectedSource) {
            if (!allowOpen) throw new Error(`Merge rank source changed: ${path}`);
            // Ordinary metadata edits may retain concurrent prose or unrelated
            // properties, but a changed ordering dependency invalidates the plan.
            for (const field of ["order", "rank"] as const) {
              if (patch[field] !== undefined && readOrderingProperties(current, path, field, "node")[field]
                !== readOrderingProperties(expectedSource, path, field, "node")[field]) {
                throw new Error(`Ordering source changed: ${path}`);
              }
            }
          }
        }
        return patchFolderNodesFrontmatter(current, patch);
      },
      undos,
      expectedSource !== undefined && !allowOpen,
    );
    return receipt.after === receipt.before ? null : receipt;
  }

  private applyTransactionalFileChange(
    file: TFile, path: string, update: (current: string) => string, undos: Undo[], merge = false,
  ): Promise<FileChangeReceipt> {
    return this.applyFileChange(file, path, update, {
      merge,
      record: (receipt) => undos.push(() => this.restoreFileChange(receipt, merge)),
    });
  }

  private async restoreFileChange(receipt: FileChangeReceipt, merge: boolean): Promise<void> {
    const { after, before, editor, file, path } = receipt;
    this.assertEntryIdentity(file, path, TFile);
    if (merge) this.merge.assertMergeNoteClosed(file, path, "target");
    if (!this.isSameOpenMarkdownTarget(editor, file, path)) throw new FolderNodesError("source_node_changed");
    if (editor === null || editor.reading) {
      const source = await this.app.vault.read(file);
      this.assertEntryIdentity(file, path, TFile);
      if (merge) this.merge.assertMergeNoteClosed(file, path, "target");
      if (!this.isSameOpenMarkdownTarget(editor, file, path)) throw new FolderNodesError("source_node_changed");
      if (source === before) return;
    }
    await this.applyFileChange(file, path, (current) => {
      if (current === before) return before;
      if (current !== after) {
        throw new Error(`Cannot safely roll back concurrently modified file: ${path}`);
      }
      return before;
    }, { merge, rollback: receipt });
  }

  private async readCurrentOrderingSource(file: TFile, path: string, operation: "ordering" | "merge" | "create"): Promise<{ source: string; editor: OpenMarkdownTarget | null }> {
    this.assertEntryIdentity(file, path, TFile);
    if (operation === "create") {
      // Creation only reads existing notes. Rank writes target the new note.
      const editor = this.findCreationOrderEditors(file, path)[0] ?? null;
      return { source: editor === null ? await this.app.vault.read(file) : editor.currentSource(), editor };
    }
    const editor = this.findOpenMarkdownTarget(file, path);
    if (editor !== null && !editor.reading) return { source: editor.currentSource(), editor };
    const assertClosed = operation === "merge" ? () => this.merge.assertMergeNoteClosed(file, path, "target") : () => this.assertOrderingNoteClosed(path);
    if (editor === null) assertClosed();
    const source = await this.app.vault.read(file);
    this.assertEntryIdentity(file, path, TFile);
    if (editor === null) assertClosed();
    else if (!this.isSameOpenMarkdownTarget(editor, file, path) || editor.currentSource() !== source) {
      throw new FolderNodesError("source_node_changed");
    }
    return { source, editor };
  }

  private assertOrderingNoteClosed(path: string): void {
    if (this.app.workspace.getLeavesOfType("markdown").some((leaf) => {
      const view = leaf.view as typeof leaf.view & { file?: TFile | null; editor?: Editor };
      return view.file?.path === path && view.editor !== undefined;
    })) throw new Error(`Cannot read current ordering while the note is open without a supported editor: ${path}`);
  }

  private async readPropertyScanSource(file: TFile): Promise<string | null> {
    const [first, ...peers] = this.openMarkdownTargets(file.path);
    if (first === undefined) return this.app.vault.cachedRead(file);
    if (first.file !== file) return null;
    const source = first.currentSource();
    return peers.every((target) => target.file === file && target.currentSource() === source) ? source : null;
  }

  private async applyFileChange(
    file: TFile,
    path: string,
    update: (current: string) => string,
    { merge, rollback, record }: {
      merge: boolean;
      rollback?: FileChangeReceipt;
      record?: (receipt: FileChangeReceipt) => void;
    },
  ): Promise<FileChangeReceipt> {
    const compensating = rollback !== undefined;
    if (!compensating) this.assertActive();
    this.assertEntryIdentity(file, path, TFile);
    if (merge) this.merge.assertMergeNoteClosed(file, path, "target");
    const openTarget = this.findOpenMarkdownTarget(file, path);
    if (compensating && !sameMarkdownTarget(openTarget, rollback.editor)) throw new FolderNodesError("source_node_changed");
    if (openTarget !== null && !openTarget.reading) {
      const before = openTarget.editor.getValue();
      const after = update(before);
      const receipt = { before, after, file, path, editor: openTarget };
      if (after === before) return receipt;
      this.assertEntryIdentity(file, path, TFile);
      if (!this.isSameOpenMarkdownTarget(openTarget, file, path)) {
        throw new Error(`Markdown editor changed before structural metadata update: ${path}`);
      }
      if (openTarget.editor.getValue() !== before) {
        throw new Error(`Markdown content changed before structural metadata update: ${path}`);
      }
      if (!compensating) this.assertActive();
      record?.(receipt);
      openTarget.editor.transaction({
        changes: [{
          from: { line: 0, ch: 0 },
          to: openTarget.editor.offsetToPos(before.length),
          text: after,
        }],
      }, "folder-nodes-structural-metadata");
      if (openTarget.editor.getValue() !== after) {
        throw new Error(`Markdown editor did not accept structural metadata update: ${path}`);
      }
      this.assertEntryIdentity(file, path, TFile);
      if (!this.isSameOpenMarkdownTarget(openTarget, file, path)) {
        throw new Error(`Markdown editor changed after structural metadata update: ${path}`);
      }
      openTarget.requestSave();
      if (openTarget.editor.getValue() !== after) {
        throw new Error(`Markdown editor changed while saving structural metadata: ${path}`);
      }
      return receipt;
    }

    let before: string | undefined;
    let after: string | undefined;
    let published: string | undefined;
    let rollbackError: unknown;
    try {
      published = await this.app.vault.process(file, (current) => {
        if (!compensating) this.assertActive();
        this.assertEntryIdentity(file, path, TFile);
        if (merge) this.merge.assertMergeNoteClosed(file, path, "target");
        if (openTarget !== null) {
          if (!this.isSameOpenMarkdownTarget(openTarget, file, path)) {
            throw new FolderNodesError("source_node_changed");
          }
          const displayed = openTarget.currentSource();
          // The Reading pane can still show the original snapshot during compensation.
          if (displayed !== current && displayed !== rollback?.before) {
            throw new FolderNodesError("source_node_changed");
          }
        } else if (this.findOpenMarkdownTarget(file, path) !== null) {
          throw new Error(`Markdown editor opened before structural metadata update: ${path}`);
        }
        before = current;
        after = update(current);
        if (before !== after) record?.({ before, after, file, path, editor: openTarget });
        return after;
      });
    } catch (cause) {
      if (!compensating || before === undefined || after === undefined) throw cause;
      rollbackError = cause;
    }
    this.assertEntryIdentity(file, path, TFile);
    if (before === undefined || after === undefined || (!compensating && published !== after)) {
      throw new Error(`Vault did not publish structural metadata update: ${path}`);
    }
    if (before !== after || compensating) {
      const current = await this.app.vault.read(file);
      this.assertEntryIdentity(file, path, TFile);
      if (merge) this.merge.assertMergeNoteClosed(file, path, "target");
      if (current !== after) throw new Error(`Vault did not persist the note update: ${path}`, { cause: rollbackError });
    }
    if (openTarget?.reading && before !== after) {
      try {
        if (this.isSameOpenMarkdownTarget(openTarget, file, path) && openTarget.currentSource() === before) {
          openTarget.refreshReading?.(after);
        }
      } catch {
        // A native refresh may still arrive. A display failure cannot erase the
        // committed write's receipt or prevent an exact rollback.
      }
    }
    return { before, after, file, path, editor: openTarget };
  }

  private openMarkdownTargets(path: string, purpose: "ordering-read" | "write" = "write"): OpenMarkdownTarget[] {
    return this.app.workspace.getLeavesOfType("markdown").flatMap((leaf) => {
      const view = leaf.view as typeof leaf.view & {
        file?: TFile | null;
        editor?: Editor;
        requestSave?: () => void;
        getMode?: () => string;
        getViewData?: () => string;
        setViewData?: (source: string, clear: boolean) => void;
      };
      if (view.file?.path !== path || view.editor === undefined ||
        (purpose === "write" && typeof view.requestSave !== "function")) return [];
      const editor = view.editor;
      const reading = view.getMode?.() === "preview";
      if (purpose === "ordering-read" && reading) return [];
      const currentSource = reading ? view.getViewData?.bind(view) : editor.getValue.bind(editor);
      if (currentSource === undefined) throw new FolderNodesError("source_node_changed");
      return [{
        editor,
        reading,
        currentSource,
        ...(reading && view.setViewData ? { refreshReading: (source: string) => view.setViewData?.(source, false) } : {}),
        file: view.file,
        leaf,
        view,
        requestSave: () => view.requestSave?.(),
      }];
    });
  }

  private findCreationOrderEditors(file: TFile, path: string): OpenMarkdownTarget[] {
    const editors = this.openMarkdownTargets(path, "ordering-read");
    if (editors.some((editor) => editor.file !== file)) throw new FolderNodesError("source_node_changed");
    return editors;
  }

  private findOpenMarkdownTarget(file: TFile, path: string): OpenMarkdownTarget | null {
    const targets = this.openMarkdownTargets(path);
    if (targets.length > 1) {
      throw new FolderNodesError("structural_note_multiple_editors", { path });
    }
    const target = targets[0] ?? null;
    if (target !== null && target.file !== file) {
      throw new Error(`Markdown file identity changed before structural metadata update: ${path}`);
    }
    return target;
  }

  private isSameOpenMarkdownTarget(
    expected: OpenMarkdownTarget | null,
    file: TFile,
    path: string,
  ): boolean {
    const current = this.findOpenMarkdownTarget(file, path);
    return sameMarkdownTarget(current, expected);
  }

  public assertEntryIdentity<T extends TAbstractFile>(
    entry: T,
    path: string,
    kind: abstract new (...args: never[]) => T,
  ): void {
    const expectedPath = vaultEntryPath(path);
    const current = expectedPath === "" ? this.app.vault.getRoot() : this.app.vault.getAbstractFileByPath(expectedPath);
    if (!(entry instanceof kind) || vaultEntryPath(entry.path) !== expectedPath || current !== entry) {
      throw new Error(`Vault entry identity changed during operation: ${path}`);
    }
  }

  private async trashCreatedFile(file: TFile, path: string, initialContent: string, assertOwned?: () => void): Promise<void> {
    await this.withUnchangedCreatedFile(file, path, initialContent, async () => {
      // A pane may claim the creation while the disk read is pending.
      const claimed = this.app.workspace.getLeavesOfType("markdown").some((leaf) => {
        const view = leaf.view as typeof leaf.view & { file?: TFile | null };
        return view.file === file || view.file?.path === path;
      });
      if (claimed) throw new FolderNodesError("created_file_open", { path },
        `Cannot roll back a created file opened in a Markdown pane: ${path}`);
      assertOwned?.();
      this.expectEvent("delete", path);
      await this.trashCreatedEntry(file, path);
    });
  }

  private async withUnchangedCreatedFile(file: TFile, path: string, content: string, use: () => Promise<void>): Promise<void> {
    this.assertEntryIdentity(file, path, TFile);
    let modified = false;
    const modification = this.app.vault.on("modify", (entry) => {
      if (entry === file) modified = true;
    });
    try {
      if (await this.app.vault.read(file) !== content || modified) {
        throw new Error(`Cannot use concurrently modified created file: ${path}`);
      }
      this.assertEntryIdentity(file, path, TFile);
      await use();
    } finally {
      this.app.vault.offref(modification);
    }
  }

  private async trashCreatedFolder(folder: TFolder, folderPath: string): Promise<void> {
    this.assertEntryIdentity(folder, folderPath, TFolder);
    if (folder.children.length > 0) {
      throw new Error(`Cannot roll back non-empty created folder: ${folderPath}`);
    }
    this.expectEvent("delete", folderPath, null, true);
    await this.trashCreatedEntry(folder, folderPath);
  }

  private async trashCreatedEntry(entry: TAbstractFile, path: string): Promise<void> {
    let failure: unknown = new Error(`Vault did not confirm removal of created entry: ${path}`);
    try {
      await this.app.fileManager.trashFile(entry);
    } catch (cause) {
      failure = cause;
    }
    if (!await this.isRemoved(entry, path)) throw failure;
  }

  private async isRemoved(entry: TAbstractFile, path: string): Promise<boolean> {
    const vault = this.app.vault;
    return !await vault.adapter.exists(path, true)
      && vault.getAbstractFileByPath(path) === null
      && vault.getAbstractFileByPath(entry.path) !== entry;
  }

  private async rollback(undos: readonly Undo[], cause: unknown): Promise<never> {
    const failures: unknown[] = [];
    for (const undo of [...undos].reverse()) {
      try { await undo(); } catch (error) { failures.push(error); }
    }
    if (failures.length > 0) throw new AggregateError([cause, ...failures], "Folder Nodes operation failed and rollback was incomplete", { cause });
    throw cause;
  }

  private assertActive(): void {
    throwIfAborted(this.lifecycle.signal);
  }

  private exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const signal = this.lifecycle.signal;
    return this.operations.run(async () => {
      throwIfAborted(signal);
      return operation();
    });
  }
}

function sameMarkdownTarget(current: OpenMarkdownTarget | null, expected: OpenMarkdownTarget | null): boolean {
  return current === null || expected === null ? current === expected
    : current.leaf === expected.leaf && current.view === expected.view
      && current.editor === expected.editor && current.reading === expected.reading;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new Error("Folder Nodes operation cancelled");
  }
}

function scanSignature(scan: MigrationScan): string {
  return JSON.stringify({
    conflicts: scan.conflicts.map(({ path, reason }) => [path, reason]),
    exemptLeafMarkdown: scan.exemptLeafMarkdown,
    ignoredFolders: scan.ignoredFolders,
    leafMoves: scan.leafMoves,
    missingNodeNotes: scan.missingNodeNotes,
  });
}

function propertyScanSignature(scan: PropertyMigrationScan): string {
  return JSON.stringify({
    scannedNotes: scan.scannedNotes,
    canonicalPropertyNotes: scan.canonicalPropertyNotes,
    legacyPropertyNotes: scan.legacyPropertyNotes,
    redundantLegacyNotes: scan.redundantLegacyNotes,
    changes: scan.changes.map(({ path, sourceFingerprint: fingerprint, summary }) => [path, fingerprint, summary]),
    conflicts: scan.conflicts.map(({ path, messages }) => [path, messages]),
    nonCanonical: scan.nonCanonical.map(({ path, messages }) => [path, messages]),
    invalidIcons: scan.invalidIcons.map(({ path, messages }) => [path, messages]),
  });
}

function sourceFingerprint(source: string): string {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < source.length; index += 1) {
    const code = source.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `${source.length}:${(first >>> 0).toString(16)}:${(second >>> 0).toString(16)}`;
}

function comparePaths<T extends { readonly path: string }>(left: T, right: T): number {
  return left.path.localeCompare(right.path, "en");
}
