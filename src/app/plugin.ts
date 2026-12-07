import { Editor, getLinkpath, Keymap, MarkdownView, Menu, Notice, parseLinktext, Platform, Plugin, TAbstractFile, TFile, TFolder, type Command } from "obsidian";

import BASE_STYLES from "../ui/styles.css";
import NODE_GRAPH_STYLES from "../ui/node-graph.css";

import { ExplorerAdapter } from "../adapters/explorer-adapter";
import { NodeService, type VisualEditBinding } from "../adapters/node-service";
import { ReferenceIndex } from "../core/reference-index";
import { VisualService } from "../adapters/visual-service";
import { refreshRibbonLabel, ribbonRegistrationTitle } from "../adapters/ribbon-host";
import { refreshItemViewTitle } from "../ui/item-view-title";
import { buildNodeName } from "../core/naming";
import { formatObsidianTimestamp } from "../adapters/obsidian-timestamp-formatter";
import { configuredEmojiFontStack } from "../core/emoji-font";
import { FolderNodesError } from "../core/folder-nodes-error";
import { isCanonicalNodeNote, normalizeVaultPath, sanitizeNodeName } from "../core/paths";
import { classifySelectionTableContext, matchesTableLinkWriteback, prepareSelectionLink } from "../core/selection-link";
import { aliasFromLinkDisplay, planUnresolvedNode, projectUnresolvedNode, type LinkAliasCandidate } from "../core/unresolved-link";
import type { FolderNodesSettings } from "../core/types";
import {
  CURRENT_SETTINGS_SCHEMA_VERSION,
  createSettingsSnapshot,
  DEFAULT_SETTINGS,
  loadSettingsData,
  SettingsSchemaIncompatibleError,
  type PersistedFolderNodesSettings,
  type SettingsCompatibility,
} from "../shared/settings";
import {
  getSettingsStorageQueue,
  SettingsSaveCoordinator,
  type SettingsSaveState,
} from "../shared/settings-save-coordinator";
import { FolderNodeContentsView, CONTENTS_VIEW_TYPE, isAlbumFile, type ContentsMenuAnchor } from "../ui/contents-view";
import { CONTENTS_MENU_SOURCE } from "../ui/contents-interactions";
import { MigrationModal } from "../ui/migration-modal";
import { NodeActionsModal, type NodeAction, type NodeActionSurface } from "../ui/node-actions-modal";
import { PropertyMigrationModal } from "../ui/property-migration-modal";
import { ScanProgressModal } from "../ui/scan-progress-modal";
import { ConfirmModal, PromptModal } from "../ui/prompt-modal";
import { SelectionCreateModal } from "../ui/selection-create-modal";
import { VisualPickerModal } from "../ui/visual-picker-modal";
import { formatError, setLanguage, t } from "../ui/i18n";
import { RuntimeStyles } from "../ui/runtime-styles";
import { onLayoutReadyOnce } from "./layout-ready";
import { DocumentEventRegistry } from "./document-event-registry";
import { findSourceEditorView } from "../adapters/source-editor";
import { claimPeriodicLink, interceptLinkNavigation, type OpenLinkArgs } from "./link-navigation";
import { folderNodesMetadataFingerprint, moveFolderNodesReferences, registerFolderNodesMetadataEvents } from "./metadata-refresh";
import { FolderNodesSettingTab } from "./settings-tab";
import { openPluginSettings } from "../adapters/plugin-settings";
import { RefreshScheduler, type RefreshBatch, type RefreshReason } from "./refresh-scheduler";
import { writeClipboardText } from "../shared/workspace-documents";

const PLUGIN_STYLES = `${BASE_STYLES}\n${NODE_GRAPH_STYLES}`;
const TABLE_LINK_READBACK_TIMEOUT_MS = 500;
const TABLE_LINK_READBACK_INTERVAL_MS = 25;

export default class FolderNodesPlugin extends Plugin {
  public override settings: FolderNodesSettings = structuredClone(DEFAULT_SETTINGS);
  public service!: NodeService;
  public visuals!: VisualService;
  private explorer!: ExplorerAdapter;
  protected readonly references = new ReferenceIndex();
  private refreshScheduler: RefreshScheduler | null = null;
  private reconcileBatches = new Map<string, { timer: number; entries: Map<string, "create" | "delete"> }>();
  private reconciliationReady = false;
  private reconcileNoticeTimer: number | null = null;
  private reconcileErrorCount = 0;
  private reconcileErrorMessages = new Set<string>();
  private readonly unresolvedLinkDocuments = new DocumentEventRegistry((event) => this.interceptUnresolvedLink(event));
  private removeLinkNavigation: (() => void) | null = null;
  private readonly metadataFingerprints = new Map<string, string>();
  private unloaded = false;
  private initialized = false;
  private settingsLoaded = false;
  private lifecycleGeneration = 0;
  private readonly runtimeStyles = new RuntimeStyles(PLUGIN_STYLES);
  private settingsTab: FolderNodesSettingTab | null = null;
  private settingsDocument: Document | null = null;
  private readonly visualPickers = new Set<VisualPickerModal>();
  private readonly localizedCommands: Command[] = [];
  private ribbonElement: HTMLElement | null = null;
  private settingsSaveWasPending = false;
  private showHiddenNodesThisSession = false;
  private readonly settingsStorageQueue = getSettingsStorageQueue(this.app, this.manifest.id);
  private readonly settingsSaver = new SettingsSaveCoordinator<PersistedFolderNodesSettings>(
    (snapshot) => this.persistSettingsSnapshot(snapshot),
    (state) => {
      if (state === "pending") {
        this.settingsSaveWasPending = true;
        this.settingsTab?.refreshPersistenceStatus();
      } else if (state === "saved" && this.settingsSaveWasPending) {
        this.settingsSaveWasPending = false;
        this.settingsTab?.refreshPersistenceStatus();
      }
    },
    this.settingsStorageQueue,
  );
  private settingsCompatibility: SettingsCompatibility = {
    status: "compatible",
    currentSchemaVersion: CURRENT_SETTINGS_SCHEMA_VERSION,
    storedSchemaVersion: 0,
  };

  public override async onload(): Promise<void> {
    if (this.unloaded) return;
    const generation = ++this.lifecycleGeneration;
    this.initialized = false;
    this.settingsLoaded = false;
    const stored: unknown = await this.settingsStorageQueue.run(() => this.loadData());
    if (this.unloaded || generation !== this.lifecycleGeneration) return;
    const loaded = loadSettingsData(stored);
    this.settings = loaded.settings;
    this.settingsCompatibility = loaded.compatibility;
    this.settingsLoaded = true;
    if (loaded.migration !== null) {
      void this.settingsSaver.save(loaded.migration).catch(() => undefined);
    }
    this.updateEmojiFontStyle();
    setLanguage(this.settings.language);
    if (loaded.discardedNodeGraphRuleCount > 0) {
      new Notice(t("nodeGraphRulesRemoved", { count: loaded.discardedNodeGraphRuleCount }), 8000);
    }
    this.showHiddenNodesThisSession = false;
    this.service = new NodeService(this.app, () => this.settings, () => this.showHiddenNodesThisSession, () => this.automaticWritesAllowed());
    this.visuals = new VisualService(this.app, this.service, () => this.settings.iconInheritance);
    this.explorer = new ExplorerAdapter(
      this.app,
      this.service,
      this.visuals,
      () => this.settings,
      () => ({
        createNode: t("createNode"), incompleteNode: t("incompleteNode"), incompleteStatus: t("incompleteStatus"), missingNodeFolder: t("missingNodeFolder"), missingNodeNote: t("missingNodeNote"),
        node: t("node"), nodeConflict: t("nodeConflict"), conflictStatus: t("conflictStatus"), root: t("root"), unmanaged: t("unmanaged"), unmanagedDetail: t("unmanagedDetail"),
        hiddenNode: t("hiddenNode"), hiddenNodeDetail: t("hiddenNodeDetail"), hiddenByNode: (path) => t("hiddenByNode", { path }),
        hiddenGap: t("errorHiddenGap"), stalePlacement: t("errorStalePlacement"), placementError: (reason) => formatError(new Error(reason)),
        hideHiddenNodesThisSession: t("hideHiddenNodesThisSession"),
        showHiddenNodesThisSession: t("showHiddenNodesThisSession"),
      }),
      (parentPath) => {
        const parent = parentPath === "" ? this.app.vault.getRoot() : this.service.getFolder(parentPath);
        if (parent !== null) this.promptCreateChild(parent);
      },
      (entry) => {
        if (entry instanceof TFolder) this.runAction(this.createAndOpenMissingNote(entry));
        else this.runAction(this.service.convertLeafNote(entry).then(() => this.refreshVisuals()));
      },
      () => this.refreshVisuals(),
      (error) => new Notice(formatError(error), 8000),
      Platform.isDesktopApp,
      () => void this.toggleHiddenNodesThisSession(),
    );
    this.refreshScheduler = new RefreshScheduler((batch) => this.applyRefresh(batch));
    this.addChild(this.explorer);
    this.registerView(CONTENTS_VIEW_TYPE, (leaf) => new FolderNodeContentsView(leaf, this.service, this.visuals, this.references, {
      createChild: (folder) => this.promptCreateChild(folder),
      createMissingNote: (folder) => this.runAction(this.createAndOpenMissingNote(folder)),
      nodeMenu: (event, folder) => this.openNodeMenu(event, folder),
      entryMenu: (anchor, entry, sourceFolder) => this.openEntryMenu(anchor, entry, sourceFolder),
      problemMenu: (anchor, entry) => this.openProblemMenu(anchor, entry),
      editVisual: (folder) => this.promptVisual(folder),
      openHomepage: () => this.runAction(this.openHomepage()),
      homepageEnabled: () => this.settings.homepageEnabled,
      refresh: () => this.refreshVisuals(),
      reportError: (error) => new Notice(formatError(error), 8000),
      openManagement: () => {
        if (openPluginSettings(this.app, this.manifest.id)) this.settingsTab?.showManagement();
        else new Notice(`${t("settings")} → ${t("management")}\n${t("managementGuideBoundary")}`, 8000);
      },
      showHealth: () => this.showHealth(),
      showHidden: () => this.runAction(this.toggleHiddenNodesThisSession()),
    }, Platform.isDesktopApp, () => ({ format: this.settings.albumCopyFormat, blankLines: this.settings.albumCopyBlankLines })));
    this.settingsTab = new FolderNodesSettingTab(this.app, this);
    this.addSettingTab(this.settingsTab);
    this.ribbonElement = this.addRibbonIcon("layout-grid", ribbonRegistrationTitle(this.app.workspace, this.manifest.id), () => this.runAction(this.openContents()));
    refreshRibbonLabel(this.app.workspace, this.ribbonElement, t("contents"));
    this.registerCommands();
    this.registerEvents();
    onLayoutReadyOnce(this.app.workspace, () => {
      if (this.unloaded || generation !== this.lifecycleGeneration) return;
      this.registerUnresolvedLinkDocument(this.app.workspace.rootSplit.win.document);
      this.ensureWorkspaceStyles();
      this.explorer.start();
      this.reconciliationReady = true;
      this.syncLinkNavigation();
      this.references.rebuild(this.app.metadataCache.resolvedLinks);
      this.seedMetadataFingerprints();
      this.app.workspace.iterateAllLeaves((leaf) => this.registerUnresolvedLinkDocument(leaf.view.containerEl.ownerDocument));
      if (this.settings.homepageEnabled && this.settings.openHomepageOnStartup) this.runAction(this.openHomepage());
    });
    this.initialized = true;
  }

  public override onunload(): void {
    if (this.unloaded) return;
    if (this.settingsLoaded && this.settingsCompatibility.status === "compatible") {
      void this.settingsSaver.flush(createSettingsSnapshot(this.settings)).catch(() => undefined);
    }
    this.settingsSaver.close();
    this.lifecycleGeneration += 1;
    this.unloaded = true;
    this.initialized = false;
    this.settingsLoaded = false;
    this.settingsTab = null;
    this.settingsDocument = null;
    this.localizedCommands.length = 0;
    this.ribbonElement = null;
    this.reconciliationReady = false;
    this.service?.dispose();
    for (const picker of this.visualPickers) picker.invalidate();
    this.visualPickers.clear();
    this.refreshScheduler?.cancel();
    this.refreshScheduler = null;
    for (const batch of this.reconcileBatches.values()) window.clearTimeout(batch.timer);
    this.reconcileBatches.clear();
    this.unresolvedLinkDocuments.clear();
    this.removeLinkNavigation?.();
    this.removeLinkNavigation = null;
    this.metadataFingerprints.clear();
    this.runtimeStyles.removeAll();
    if (this.reconcileNoticeTimer !== null) window.clearTimeout(this.reconcileNoticeTimer);
    this.reconcileNoticeTimer = null;
    for (const leaf of this.app.workspace.getLeavesOfType(CONTENTS_VIEW_TYPE)) leaf.detach();
  }

  public async saveSettings(): Promise<void> {
    if (this.settingsCompatibility.status === "incompatible") {
      throw new SettingsSchemaIncompatibleError(this.settingsCompatibility);
    }
    this.syncLinkNavigation();
    await this.settingsSaver.save(createSettingsSnapshot(this.settings));
  }

  private async persistSettingsSnapshot(snapshot: PersistedFolderNodesSettings): Promise<void> {
    const { compatibility } = loadSettingsData(await this.loadData());
    if (compatibility.status === "incompatible") {
      this.settingsCompatibility = compatibility;
      this.syncLinkNavigation();
      this.settingsTab?.refreshPersistenceStatus();
    }
    if (this.settingsCompatibility.status === "incompatible") {
      throw new SettingsSchemaIncompatibleError(this.settingsCompatibility);
    }
    // This read guards observable schemas, not an atomic compare-and-swap with external writers.
    await this.saveData(snapshot);
  }

  public getSettingsCompatibility(): SettingsCompatibility {
    return this.settingsCompatibility;
  }

  public getSettingsSaveState(): SettingsSaveState | "blocked" {
    if (this.settingsCompatibility.status === "incompatible") return "blocked";
    return this.settingsSaver.getState();
  }

  public async retrySettingsSave(): Promise<void> {
    if (this.settingsCompatibility.status === "incompatible") {
      throw new SettingsSchemaIncompatibleError(this.settingsCompatibility);
    }
    const wasPending = this.settingsSaver.getState() === "pending";
    await this.settingsSaver.retry();
    if (wasPending && this.settingsSaver.getState() === "saved" && !this.unloaded) {
      await this.reconcileSettingsChange();
    }
  }

  public ensureStyles(document: Document): void {
    this.runtimeStyles.install(document);
  }

  public setSettingsDocument(document: Document | null): void {
    if (this.unloaded) return;
    const previous = this.settingsDocument;
    this.settingsDocument = document;
    if (previous !== null && previous !== document) this.ensureWorkspaceStyles();
    else if (document !== null) this.ensureStyles(document);
  }

  public applyEmojiFontSetting(): void {
    this.updateEmojiFontStyle();
    this.refreshVisuals();
  }

  public async applyLanguageSetting(): Promise<void> {
    setLanguage(this.settings.language);
    this.refreshLocalizedChrome();
    this.refreshVisuals();
    await this.saveSettings();
    await this.refreshLocalizedViewTitles();
  }

  protected async refreshLocalizedViewTitles(): Promise<void> {
    await Promise.all(this.app.workspace.getLeavesOfType(CONTENTS_VIEW_TYPE).map(async (leaf) => {
      await leaf.setViewState(leaf.getViewState(), leaf.getEphemeralState());
      refreshItemViewTitle(leaf.view);
    }));
  }

  public previewSelectionName(selection: string): string {
    const file = this.app.workspace.getActiveFile();
    return sanitizeNodeName(buildNodeName({
      selection,
      currentFile: file?.basename ?? t("currentFile"),
      currentNode: file?.parent?.name ?? this.app.vault.getName(),
      currentHeading: t("currentHeading"),
      now: new Date(),
    }, this.settings.prefix, this.settings.suffix, formatObsidianTimestamp));
  }

  public refreshVisuals(path?: string, reason?: RefreshReason): void {
    if (!this.unloaded) this.refreshScheduler?.request(path, reason);
  }

  protected get pluginLifecycleActive(): boolean {
    return this.initialized && !this.unloaded;
  }

  public async reconcileSettingsChange(): Promise<void> {
    if (!this.settings.hiddenNodesEnabled) this.showHiddenNodesThisSession = false;
    this.refreshLocalizedChrome();
    this.refreshVisuals();
  }

  public async toggleHiddenNodesThisSession(): Promise<void> {
    if (!this.settings.hiddenNodesEnabled) return;
    this.showHiddenNodesThisSession = !this.showHiddenNodesThisSession;
    await this.reconcileSettingsChange();
  }

  public openBatchOrganize(): void { this.showStructureScan(); }
  public openPropertyMigration(): void { this.showPropertyScan(false); }
  public showHealth(): void { this.showPropertyScan(true); }

  public async openHomepage(): Promise<void> {
    if (!this.settings.homepageEnabled) {
      new Notice(t("homepageDisabled"));
      return;
    }
    const note = this.service.getCanonicalFile("");
    if (note === null) {
      new Notice(t("homepageMissing"), 8000);
      return;
    }
    await this.app.workspace.getLeaf(false).openFile(note);
  }

  public promptCreateChild(parent = this.currentFolder()): void {
    const target = parent ?? this.app.vault.getRoot();
    new PromptModal(this.app, t("createChild"), "", t("create"), async (name) => {
      const note = await this.service.createNode(target.path, name);
      await this.app.workspace.getLeaf(false).openFile(note);
      this.refreshVisuals();
    }).open();
  }

  public openProblemMenu(anchor: ContentsMenuAnchor, entry: TFolder | TFile): void {
    const menu = new Menu();
    this.addProblemMenuItems(menu, entry);
    menu.addItem((item) => item.setTitle(t("revealInExplorer")).setIcon("folder-search").onClick(() => this.runAction(this.revealEntry(entry))));
    this.showMenu(menu, anchor);
  }

  private addProblemMenuItems(menu: Menu, entry: TFolder | TFile): void {
    if (entry instanceof TFolder) {
      const conflict = this.service.nodeNoteCandidates(entry.path).length > 1;
      if (!conflict) {
        menu.addItem((item) => item.setTitle(t("createMissingNodeNote")).setIcon("file-plus").onClick(() => {
          void this.runRepair(async () => { await this.service.completeFolder(entry); });
        }));
      }
      menu.addItem((item) => item.setTitle(t("contents")).setIcon("layout-grid").onClick(() => this.runAction(this.openContents(entry))));
      if (!conflict) menu.addItem((item) => item.setTitle(t("setUnmanaged")).setIcon("shield-off").onClick(() => void this.setFolderUnmanaged(entry.path)));
    } else {
      menu.addItem((item) => item.setTitle(t("open")).setIcon("file").onClick(() => this.runAction(this.app.workspace.getLeaf(false).openFile(entry))));
      if (this.service.nodeNoteRole(entry) !== "conflict") {
        menu.addItem((item) => item.setTitle(t("convertToNode")).setIcon("folder-plus").onClick(() => {
          void this.runRepair(async () => { await this.service.convertLeafNote(entry); });
        }));
        menu.addItem((item) => item.setTitle(t("setUnmanaged")).setIcon("shield-off").onClick(() => void this.setLeafUnmanaged(entry.path)));
      }
    }
  }

  private async createAndOpenMissingNote(folder: TFolder): Promise<void> {
    await this.runRepair(async () => {
      const note = await this.service.completeFolder(folder);
      await this.app.workspace.getLeaf(false).openFile(note);
    });
  }

  public openNodeMenu(anchor: ContentsMenuAnchor, folder: TFolder, surface: NodeActionSurface = "contents", contribute?: (menu: Menu) => void): void {
    const menu = new Menu();
    menu.addItem((item) => item.setTitle(t("open")).setIcon("file-text").onClick(() => this.runAction(this.service.openFolderNode(folder.path))));
    menu.addItem((item) => item.setTitle(t("openNewTab")).setIcon("file-plus").onClick(() => this.runAction(this.service.openFolderNode(folder.path, true))));
    menu.addItem((item) => item.setTitle(t("revealInExplorer")).setIcon("folder-search").onClick(() => this.runAction(this.revealEntry(folder))));
    contribute?.(menu);
    menu.addItem((item) => item.setTitle(t("createChild")).setIcon("folder-plus").onClick(() => this.promptCreateChild(folder)));
    menu.addItem((item) => item.setTitle(t("nodeActions")).setIcon("sliders-horizontal").onClick(() => this.openNodeActions(folder, surface)));
    this.showMenu(menu, anchor);
  }

  protected contributeNodeActions(actions: NodeAction[], folder: TFolder, surface: NodeActionSurface): void {
    void actions;
    void folder;
    void surface;
  }

  public promptVisual(folder: TFolder): void {
    try {
      const generation = this.lifecycleGeneration;
      const visuals = this.visuals;
      const edit = visuals.beginEdit(folder);
      const picker = new VisualPickerModal(this.app, folder, edit.values,
        (values) => visuals.preview(folder, values), (values) => visuals.diagnostics(values), async (values) => {
        await edit.save(values);
        if (!this.unloaded && generation === this.lifecycleGeneration) this.refreshVisuals();
      }, () => this.visualPickers.delete(picker));
      this.visualPickers.add(picker);
      picker.open();
    } catch (error) {
      new Notice(formatError(error), 8000);
    }
  }

  private showStructureScan(): void {
    const controller = new AbortController();
    const progressModal = new ScanProgressModal(this.app, () => controller.abort(new Error("Folder Nodes scan cancelled")));
    progressModal.open();
    void this.service.scanAsync((completed, total) => progressModal.update(completed, total), controller.signal)
      .then((scan) => {
        progressModal.finish();
        if (this.unloaded) return;
        new MigrationModal(this.app, scan, async (progress) => {
          await this.service.migrate(scan, progress);
          this.refreshVisuals();
        }, false).open();
      })
      .catch((error) => {
        if (!controller.signal.aborted) progressModal.finish();
        if (!this.unloaded && !controller.signal.aborted) new Notice(formatError(error), 8000);
      });
  }

  private showPropertyScan(healthMode: boolean): void {
    const controller = new AbortController();
    const progressModal = new ScanProgressModal(
      this.app,
      () => controller.abort(new Error("Folder Nodes scan cancelled")),
      healthMode ? "health" : "properties",
    );
    progressModal.open();
    const progress = {
      properties: { completed: 0, total: 1 },
      structure: { completed: 0, total: healthMode ? 1 : 0 },
    };
    const update = (): void => progressModal.update(
      progress.properties.completed + progress.structure.completed,
      progress.properties.total + progress.structure.total,
    );
    const properties = this.service.scanPropertiesAsync((completed, total) => {
      progress.properties = { completed, total };
      update();
    }, controller.signal);
    const structure = healthMode
      ? this.service.scanAsync((completed, total) => {
        progress.structure = { completed, total };
        update();
      }, controller.signal)
      : Promise.resolve(null);
    void Promise.all([properties, structure])
      .then(([propertyScan, structureScan]) => {
        progressModal.finish();
        if (this.unloaded) return;
        new PropertyMigrationModal(this.app, propertyScan, async (signal, onStep) => {
          await this.service.migrateProperties(propertyScan, onStep, signal);
          this.refreshVisuals();
        }, healthMode, structureScan).open();
      })
      .catch((error) => {
        if (!controller.signal.aborted) progressModal.finish();
        if (!this.unloaded && !controller.signal.aborted) new Notice(formatError(error), 8000);
      });
  }

  protected registerCommand(command: Command): void {
    this.localizedCommands.push(this.addCommand(command));
  }

  private refreshLocalizedChrome(): void {
    refreshRibbonLabel(this.app.workspace, this.ribbonElement, t("contents"));
    const names = this.localizedCommandNames();
    const idPrefix = `${this.manifest.id}:`;
    const namePrefix = `${this.manifest.name}: `;
    for (const command of this.localizedCommands) {
      const localId = command.id.startsWith(idPrefix) ? command.id.slice(idPrefix.length) : command.id;
      const localizedName = names[localId];
      if (localizedName === undefined) continue;
      command.name = command.name.startsWith(namePrefix)
        ? `${namePrefix}${localizedName}`
        : localizedName;
    }
  }

  protected localizedCommandNames(): Record<string, string> {
    return {
      "review-vault-changes": t("batchOrganize"),
      "migrate-properties": t("propertyMigration"),
      health: t("health"),
      "open-homepage": t("openHomepage"),
      "create-child-node": t("createChild"),
      "create-from-selection": t("createSelection"),
      "open-contents": t("contents"),
      "toggle-hidden-nodes": t(this.showHiddenNodesThisSession
        ? "hideHiddenNodesThisSession"
        : "showHiddenNodesThisSession"),
      "rename-node": t("renameCurrentNode"),
      "move-node": t("moveContainingNode"),
      "merge-node": t("mergeContainingNode"),
      "move-node-up": t("moveUp"),
      "move-node-down": t("moveDown"),
    };
  }

  private registerCommands(): void {
    this.registerCommand({ id: "review-vault-changes", name: t("batchOrganize"), callback: () => this.openBatchOrganize() });
    this.registerCommand({ id: "migrate-properties", name: t("propertyMigration"), callback: () => this.openPropertyMigration() });
    this.registerCommand({ id: "health", name: t("health"), callback: () => this.showHealth() });
    this.registerCommand({ id: "open-homepage", name: t("openHomepage"), callback: () => this.runAction(this.openHomepage()) });
    this.registerCommand({ id: "create-child-node", name: t("createChild"), callback: () => this.promptCreateChild() });
    this.registerCommand({
      id: "create-from-selection",
      name: t("createSelection"),
      editorCheckCallback: (checking, editor, view) => {
        if (editor.getSelection().trim() === "") return false;
        if (!checking) this.previewSelectionCreation(editor, view.file);
        return true;
      },
    });
    this.registerCommand({ id: "open-contents", name: t("contents"), callback: () => this.runAction(this.openContents()) });
    this.registerCommand({
      id: "toggle-hidden-nodes",
      name: t("showHiddenNodesThisSession"),
      checkCallback: (checking) => {
        if (!this.settings.hiddenNodesEnabled) return false;
        if (!checking) void this.toggleHiddenNodesThisSession();
        return true;
      },
    });
    this.registerCommand({ id: "rename-node", name: t("renameCurrentNode"), callback: () => this.promptRenameCurrent() });
    this.registerCommand({ id: "move-node", name: t("moveContainingNode"), callback: () => this.promptMoveCurrent() });
    this.registerCommand({ id: "merge-node", name: t("mergeContainingNode"), callback: () => this.promptMergeCurrent() });
    this.registerCommand({ id: "move-node-up", name: t("moveUp"), callback: () => this.runAction(this.reorderCurrent(-1)) });
    this.registerCommand({ id: "move-node-down", name: t("moveDown"), callback: () => this.runAction(this.reorderCurrent(1)) });
  }

  private registerEvents(): void {
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof TFile && isAlbumFile(file)) this.refreshVisuals(file.path, "album");
    }));
    this.registerEvent(this.app.vault.on("create", (entry) => {
      if (entry instanceof TFile) this.metadataFingerprints.set(entry.path, this.metadataFingerprint(entry));
      if (this.service.consumeExpectedEvent("create", entry.path)) { this.refreshVisuals(entry.path); return; }
      this.scheduleReconcile(entry.path, "create");
    }));
    this.registerEvent(this.app.vault.on("delete", (entry) => {
      this.removeMetadataFingerprints(entry.path, entry instanceof TFolder);
      const affected = this.references.removeSource(entry.path, entry instanceof TFolder);
      for (const path of affected) this.refreshVisuals(path, "reference");
      if (this.service.consumeExpectedEvent("delete", entry.path)) { this.refreshVisuals(entry.path); return; }
      this.scheduleReconcile(entry.path, "delete");
    }));
    this.registerEvent(this.app.vault.on("rename", (entry, oldPath) => {
      this.remapMetadataFingerprints(entry.path, oldPath, entry instanceof TFolder);
      this.remapUnmanagedPaths(entry, oldPath);
      const affected = moveFolderNodesReferences(this.references, entry, oldPath, this.app.metadataCache.resolvedLinks);
      for (const path of affected) this.refreshVisuals(path, "reference");
      if (this.service.consumeExpectedEvent("rename", entry.path, oldPath)) {
        this.refreshVisuals(oldPath);
        this.refreshVisuals(entry.path);
        return;
      }
      if (this.reconciliationReady && this.automaticWritesAllowed()) void this.service.reconcileRenamed(entry, oldPath)
        .then(() => this.refreshVisuals())
        .catch((error) => this.reportReconcileError(error));
      else if (this.reconciliationReady) this.refreshVisuals();
    }));
    this.registerEvent(this.app.workspace.on("file-menu", (menu, entry, source) => {
      if (source !== CONTENTS_MENU_SOURCE) this.addContextMenu(menu, entry);
    }));
    this.registerEvent(this.app.workspace.on("editor-menu", (menu, editor, info) => {
      if (editor.getSelection().trim() === "" || info.file === null) return;
      menu.addItem((item) => item.setTitle(t("createSelection")).setIcon("folder-plus").onClick(() => this.previewSelectionCreation(editor, info.file)));
    }));
    this.registerEvent(this.app.workspace.on("window-open", (_workspaceWindow, window) => {
      this.ensureStyles(window.document);
      this.registerUnresolvedLinkDocument(window.document);
    }));
    this.registerEvent(this.app.workspace.on("css-change", () => this.ensureWorkspaceStyles()));
    this.registerEvent(this.app.workspace.on("layout-change", () => {
      this.ensureWorkspaceStyles();
      this.explorer.refresh();
    }));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => {
      this.updateContentsView();
      this.refreshVisuals(undefined, "active-leaf");
    }));
    for (const event of registerFolderNodesMetadataEvents(
      this.app.metadataCache, this.metadataFingerprints, this.references,
      (path, reason) => this.refreshVisuals(path, reason),
    )) this.registerEvent(event);
  }

  private metadataFingerprint(file: TFile): string {
    return folderNodesMetadataFingerprint(this.app.metadataCache.getFileCache(file)?.frontmatter);
  }

  private seedMetadataFingerprints(): void {
    this.metadataFingerprints.clear();
    for (const file of this.app.vault.getMarkdownFiles()) {
      this.metadataFingerprints.set(file.path, this.metadataFingerprint(file));
    }
  }

  private removeMetadataFingerprints(path: string, recursive: boolean): void {
    const normalized = normalizeVaultPath(path);
    this.metadataFingerprints.delete(normalized);
    if (!recursive) return;
    for (const key of this.metadataFingerprints.keys()) {
      if (key.startsWith(`${normalized}/`)) this.metadataFingerprints.delete(key);
    }
  }

  private remapMetadataFingerprints(newPath: string, oldPath: string, recursive: boolean): void {
    const normalizedNew = normalizeVaultPath(newPath);
    const normalizedOld = normalizeVaultPath(oldPath);
    if (!recursive) {
      const fingerprint = this.metadataFingerprints.get(normalizedOld);
      if (fingerprint !== undefined) {
        this.metadataFingerprints.delete(normalizedOld);
        this.metadataFingerprints.set(normalizedNew, fingerprint);
      }
      return;
    }
    for (const [key, fingerprint] of [...this.metadataFingerprints]) {
      if (!key.startsWith(`${normalizedOld}/`)) continue;
      this.metadataFingerprints.delete(key);
      const suffix = key.slice(normalizedOld.length);
      this.metadataFingerprints.set(`${normalizedNew}${suffix}`, fingerprint);
    }
  }

  private scheduleReconcile(path: string, kind: "create" | "delete"): void {
    if (!this.reconciliationReady) return;
    const key = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : path;
    const existing = this.reconcileBatches.get(key);
    if (existing !== undefined) window.clearTimeout(existing.timer);
    const entries = existing?.entries ?? new Map<string, "create" | "delete">();
    entries.set(path, kind);
    const timer = window.setTimeout(() => {
      this.reconcileBatches.delete(key);
      void (async () => {
        for (const [entryPath, entryKind] of entries) {
          try {
            if (entryKind === "create") await this.service.reconcileCreated(entryPath);
            else await this.service.reconcileDeleted(entryPath);
          } catch (error) {
            this.reportReconcileError(error);
          }
        }
        this.refreshVisuals();
      })();
    }, 750);
    this.reconcileBatches.set(key, { timer, entries });
  }

  private registerUnresolvedLinkDocument(document: Document): void {
    this.unresolvedLinkDocuments.add(document);
  }

  private ensureWorkspaceStyles(): void {
    const documents = new Set<Document>([this.app.workspace.rootSplit.win.document]);
    this.app.workspace.iterateAllLeaves((leaf) => documents.add(leaf.view.containerEl.ownerDocument));
    this.unresolvedLinkDocuments.reconcile(documents);
    if (this.settingsDocument !== null) documents.add(this.settingsDocument);
    this.runtimeStyles.reconcile(documents);
  }

  private updateEmojiFontStyle(): void {
    this.runtimeStyles.setBodyProperty(
      "--folder-nodes-configured-emoji-font",
      configuredEmojiFontStack(this.settings.emojiFont),
    );
  }

  private automaticWritesAllowed(): boolean {
    return !this.unloaded && this.settingsCompatibility.status === "compatible";
  }

  private syncLinkNavigation(): void {
    if (!this.settings.createNodesFromLinks || !this.reconciliationReady || !this.automaticWritesAllowed()) {
      this.removeLinkNavigation?.();
      this.removeLinkNavigation = null;
    } else {
      this.removeLinkNavigation ??= interceptLinkNavigation(this.app.workspace, (...args) => {
        const action = this.openMissingLink(args);
        return action?.catch((error: unknown) => this.reportActionError(error)) ?? null;
      });
    }
  }

  private interceptUnresolvedLink(event: MouseEvent): void {
    if (!this.settings.createNodesFromLinks || event.defaultPrevented || (event.button !== 0 && event.button !== 1)) return;
    const target = event.target as { closest?: (selector: string) => Element | null } | null;
    const link = target?.closest?.("a.internal-link.is-unresolved");
    const rawLinkText = link?.getAttribute("data-href")?.trim();
    if (link === null || link === undefined || rawLinkText === undefined || rawLinkText === "") return;
    // Let the editor distinguish positioning the caret from actually following a link.
    // Embedded notes and canvases have their own source context. Let Obsidian supply it.
    if (link.closest(".cm-editor, .markdown-source-view, .internal-embed, .markdown-embed, .canvas-wrapper") !== null) return;
    const view = this.sourceViewForLink(link);
    if (!view?.file) return;
    const pane = event.button === 1 ? "tab" : Keymap.isModEvent(event);
    const action = this.openMissingLink([rawLinkText, view.file.path, pane], link.textContent ?? "", view);
    if (action === null) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.runAction(action);
  }

  private openMissingLink(args: OpenLinkArgs, visibleText?: string, clickedView?: MarkdownView): Promise<void> | null {
    if (!this.settings.createNodesFromLinks || !this.automaticWritesAllowed()) return null;
    const [rawLinkText, sourcePath, pane, viewState] = args;
    const source = this.app.vault.getFileByPath(sourcePath);
    if (source?.extension.toLowerCase() !== "md" || source.path !== sourcePath) return null;
    const { path, subpath } = parseLinktext(rawLinkText);
    const linkPath = path.trim();
    if (linkPath === "" || this.app.metadataCache.getFirstLinkpathDest(linkPath, source.path) !== null) return null;
    const requestedFile = linkPath.toLocaleLowerCase().endsWith(".md") ? linkPath : `${linkPath}.md`;
    const defaultParent = this.app.fileManager.getNewFileParent(source.path, requestedFile);
    const plan = planUnresolvedNode(linkPath, defaultParent.path);
    if (plan === null) return null;
    const projected = projectUnresolvedNode(plan, (candidate) => this.app.vault.getAbstractFileByPath(candidate)?.path ?? null);
    if ([plan, projected].some((candidate) => this.service.isIgnoredPath(candidate.nodePath) || this.service.isLeafNoteExempt(candidate.leafPath))) return null;
    const state = subpath ? { ...viewState, eState: { ...viewState?.eState, subpath } } : viewState;
    const origin = pane ? null : clickedView ?? this.app.workspace.getActiveViewOfType(MarkdownView);
    // Metadata may lag a recent creation. Exact existing notes take precedence over a new node.
    const paths = new Set([requestedFile, plan.leafPath, normalizeVaultPath(`${source.parent?.path ?? ""}/${requestedFile}`)]);
    if (projected.conflict === null) paths.add(projected.leafPath);
    let existing: TFile | null = null;
    for (const candidate of paths) {
      const file = this.app.vault.getFileByPath(candidate);
      if (file === null) continue;
      if (file.path !== candidate || (existing !== null && existing !== file)) return null;
      existing = file;
    }
    if (existing !== null) return this.openLinkFile(Promise.resolve(existing), pane, state, origin);
    const claimed = claimPeriodicLink(this.app.workspace, args);
    if (claimed !== null) return claimed;
    if (projected.conflict !== null) return Promise.reject(new Error(`Path already exists: ${projected.conflict}`));
    const alias = this.settings.addSelectionAlias ? this.linkAlias(source, linkPath, rawLinkText, visibleText) : null;
    const created = this.service.createNodePath(plan.nodePath, alias === null ? {} : { alias });
    return this.openLinkFile(created, pane, state, origin).then(() => { if (!this.unloaded) this.refreshVisuals(); });
  }

  private linkAlias(source: TFile, linkPath: string, rawLinkText: string, visibleText?: string): string | null {
    const candidates: LinkAliasCandidate[] = (this.app.metadataCache.getFileCache(source)?.links ?? [])
      .filter((candidate) => candidate.link === rawLinkText)
      .map((candidate) => ({
        linkPath: getLinkpath(candidate.link), original: candidate.original,
        ...(candidate.displayText === undefined ? {} : { displayText: candidate.displayText }),
      }));
    // The public navigation method receives the destination without display text.
    // Multiple authored occurrences can identify the alias only when all agree.
    const display = visibleText ?? (new Set(candidates.map((item) => item.displayText)).size === 1 ? candidates[0]?.displayText : undefined);
    return display ? aliasFromLinkDisplay(linkPath, display, candidates, visibleText !== undefined && rawLinkText === linkPath) : null;
  }

  private sourceViewForLink(link: Element): MarkdownView | null {
    let source: MarkdownView | null = null;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (source === null && leaf.view instanceof MarkdownView && leaf.view.containerEl.contains(link)) source = leaf.view;
    });
    return source;
  }

  private async openLinkFile(file: Promise<TFile>, pane: OpenLinkArgs[2], state: OpenLinkArgs[3], origin: MarkdownView | null): Promise<void> {
    const sourceFile = origin?.file;
    const note = await file;
    if (this.unloaded) return;
    const reuse = origin?.navigation && origin.containerEl.isConnected && origin.leaf.view === origin
      && origin.file === sourceFile && !origin.leaf.getViewState().pinned;
    const leaf = reuse ? origin.leaf : this.app.workspace.getLeaf(origin ? "tab" : pane);
    await leaf.openFile(note, state);
  }

  private reportReconcileError(error: unknown): void {
    if (this.unloaded) return;
    this.reconcileErrorCount += 1;
    this.reconcileErrorMessages.add(formatError(error));
    if (this.reconcileNoticeTimer !== null) window.clearTimeout(this.reconcileNoticeTimer);
    this.reconcileNoticeTimer = window.setTimeout(() => {
      const messages = [...this.reconcileErrorMessages];
      const message = this.reconcileErrorCount === 1
        ? messages[0] ?? t("errorGeneric", { message: "Unknown reconciliation error" })
        : t("reconcileErrorsSummary", { count: this.reconcileErrorCount, message: messages[0] ?? "" });
      new Notice(message, 8000);
      this.reconcileErrorCount = 0;
      this.reconcileErrorMessages.clear();
      this.reconcileNoticeTimer = null;
    }, 1000);
  }

  private addContextMenu(menu: Menu, entry: TAbstractFile): void {
    if (!(entry instanceof TFile) && !(entry instanceof TFolder)) return;
    if (entry instanceof TFolder) {
      const identity = this.service.folderIdentity(entry.path);
      if (identity === "ordinary") return;
      menu.addSeparator();
      if (identity === "unmanaged") menu.addItem((item) => item.setTitle(t("manageAgain")).setIcon("shield-check").onClick(() => void this.manageFolder(entry.path)));
      else if (identity === "incomplete" || identity === "conflict") this.addProblemMenuItems(menu, entry);
      else this.addNativeNodeMenuItems(menu, entry, "native-folder");
      return;
    }
    const folder = this.service.folderForFile(entry);
    if (folder === null) return;
    const identity = this.service.fileIdentity(entry);
    if (identity === "node-note") {
      menu.addSeparator();
      this.addNativeNodeMenuItems(menu, folder, "native-note");
      return;
    }
    if (identity === "unmanaged") {
      menu.addSeparator();
      menu.addItem((item) => item.setTitle(t("manageAgain")).setIcon("shield-check").onClick(() => void this.manageLeaf(entry.path)));
      return;
    }
    if (identity === "incomplete" || identity === "conflict") {
      menu.addSeparator();
      this.addProblemMenuItems(menu, entry);
      return;
    }
    if (entry.extension.toLocaleLowerCase() === "md" && !this.service.isIgnoredPath(folder.path) && !this.service.isLeafNoteExempt(entry.path)) {
      menu.addSeparator();
      menu.addItem((item) => item.setTitle(t("convertToNode")).setIcon("folder-plus").onClick(() => {
        void this.runRepair(async () => { await this.service.convertLeafNote(entry); });
      }));
    }
  }

  private addNativeNodeMenuItems(menu: Menu, folder: TFolder, surface: Extract<NodeActionSurface, "native-folder" | "native-note">): void {
    menu.addItem((item) => item.setTitle(t("contents")).setIcon("layout-grid").onClick(() => this.runAction(this.openContents(folder))));
    menu.addItem((item) => item.setTitle(t("createChild")).setIcon("folder-plus").onClick(() => this.promptCreateChild(folder)));
    menu.addItem((item) => item.setTitle(t("nodeActions")).setIcon("sliders-horizontal").onClick(() => this.openNodeActions(folder, surface)));
  }

  private openNodeActions(folder: TFolder, surface: NodeActionSurface): void {
    const nodeName = normalizeVaultPath(folder.path) === "" ? this.app.vault.getName() : folder.name;
    new NodeActionsModal(
      this.app,
      nodeName,
      this.buildNodeActions(folder, surface),
      (error) => new Notice(formatError(error), 8000),
    ).open();
  }

  private buildNodeActions(folder: TFolder, surface: NodeActionSurface): NodeAction[] {
    const actions: NodeAction[] = [];
    const root = normalizeVaultPath(folder.path) === "";
    const hasNote = this.service.getCanonicalFile(folder.path) !== null;
    actions.push(
      { id: "open", group: "open", icon: "file-text", title: t("openCurrentNodeNote"), disabled: !hasNote, run: () => this.service.openFolderNode(folder.path) },
      { id: "open-new-tab", group: "open", icon: "file-plus", title: t("openNewTab"), disabled: !hasNote, run: () => this.service.openFolderNode(folder.path, true) },
    );
    if (surface !== "contents") {
      actions.push({ id: "contents", group: "open", icon: "layout-grid", title: t("contents"), run: () => this.openContents(folder) });
    }
    if (surface !== "native-folder") {
      actions.push({ id: "reveal", group: "open", icon: "folder-search", title: t("revealInExplorer"), run: () => this.revealEntry(folder) });
    }
    actions.push({ id: "visual", group: "appearance", icon: "palette", title: t("editVisual"), disabled: !hasNote, run: () => this.promptVisual(folder) });
    if (!root) {
      const hidden = this.service.hiddenState(folder.path);
      if (hidden.explicit) {
        actions.push({
          id: "unhide",
          group: "appearance",
          icon: "eye",
          title: t("unhideNode"),
          run: () => this.runRepair(async () => {
            await this.service.setNodeHidden(folder, false);
            await this.reconcileSettingsChange();
          }),
        });
      } else if (hidden.sourcePath !== null) {
        actions.push({ id: "hidden-by", group: "appearance", icon: "eye-off", title: t("hiddenByNode", { path: hidden.sourcePath }), disabled: true, run: () => undefined });
      } else {
        actions.push({
          id: "hide",
          group: "appearance",
          icon: "eye-off",
          title: t("hideNodeSubtree"),
          run: () => this.runRepair(async () => {
            await this.service.setNodeHidden(folder, true);
            await this.reconcileSettingsChange();
          }),
        });
      }
    }
    actions.push({ id: "create-child", group: "structure", icon: "folder-plus", title: t("createChild"), run: () => this.promptCreateChild(folder) });
    const childOrder = this.service.sortMode(folder.path);
    actions.push({
      id: "child-order",
      group: "structure",
      icon: childOrder === "manual" ? "list-ordered" : "arrow-down-a-z",
      title: childOrder === "manual" ? t("childOrderManual") : t("childOrderNatural"),
      disabled: !hasNote,
      run: () => this.runRepair(() => this.service.setChildOrderMode(folder.path, childOrder === "manual" ? "natural" : "manual")),
    });
    if (!root) {
      actions.push(
        { id: "rename", group: "structure", icon: "pencil", title: t("rename"), run: () => this.promptRename(folder) },
        { id: "move", group: "structure", icon: "folder-input", title: t("move"), run: () => this.promptMove(folder) },
        { id: "merge", group: "structure", icon: "combine", title: t("merge"), run: () => this.promptMerge(folder) },
        { id: "move-up", group: "structure", icon: "arrow-up", title: t("moveUp"), disabled: !this.service.canReorder(folder, -1), run: () => this.runRepair(() => this.service.reorder(folder, -1)) },
        { id: "move-down", group: "structure", icon: "arrow-down", title: t("moveDown"), disabled: !this.service.canReorder(folder, 1), run: () => this.runRepair(() => this.service.reorder(folder, 1)) },
        { id: "unmanaged", group: "management", icon: "shield-off", title: t("setUnmanagedSubtree"), run: () => this.setFolderUnmanaged(folder.path) },
        { id: "delete", group: "management", icon: "trash-2", title: t("deleteNodeSubtree"), warning: true, run: () => this.confirmDelete(folder) },
      );
    }
    this.contributeNodeActions(actions, folder, surface);
    return actions;
  }

  private openEntryMenu(anchor: ContentsMenuAnchor, entry: TAbstractFile, sourceFolder: TFolder): void {
    const ownerDocument = isMouseEventAnchor(anchor)
      ? anchor.view?.document ?? (anchor.target as Node | null)?.ownerDocument ?? null
      : anchor.ownerDocument;
    const menu = new Menu();
    if (entry instanceof TFolder) {
      menu.addItem((item) => item.setTitle(t("contents")).setIcon("layout-grid").onClick(() => this.runAction(this.openContents(entry))));
      menu.addItem((item) => item.setTitle(t("revealInExplorer")).setIcon("folder-search").onClick(() => this.runAction(this.revealEntry(entry))));
      if (this.service.isIgnoredRootPath(entry.path)) menu.addItem((item) => item.setTitle(t("manageAgain")).setIcon("shield-check").onClick(() => void this.manageFolder(entry.path)));
    } else if (entry instanceof TFile) {
      menu.addItem((item) => item.setTitle(t("open")).setIcon("file").onClick(() => this.runAction(this.app.workspace.getLeaf(false).openFile(entry))));
      menu.addItem((item) => item.setTitle(t("openNewTab")).setIcon("file-plus").onClick(() => this.runAction(this.app.workspace.getLeaf(true).openFile(entry))));
      menu.addItem((item) => item.setTitle(t("revealInExplorer")).setIcon("folder-search").onClick(() => this.runAction(this.revealEntry(entry))));
      menu.addItem((item) => item.setTitle(t("copyLink")).setIcon("copy").onClick(() => {
        const sourcePath = this.service.getCanonicalFile(sourceFolder.path)?.path ?? "";
        this.runAction(this.copyFileLink(entry, sourcePath, ownerDocument));
      }));
      if (
        !this.service.isIgnoredPath(sourceFolder.path) &&
        this.service.getCanonicalFile(sourceFolder.path) !== null &&
        ["avif", "bmp", "gif", "jpeg", "jpg", "png", "svg", "webp"].includes(entry.extension.toLocaleLowerCase())
      ) {
        const generation = this.lifecycleGeneration;
        const binding: VisualEditBinding = {
          ...this.service.captureVisualEdit(sourceFolder), sourceFile: { file: entry, path: entry.path },
        };
        const filePath = entry.path;
        menu.addItem((item) => item.setTitle(t("setAsVisual")).setIcon("image").onClick(() => {
          if (!this.unloaded && generation === this.lifecycleGeneration) this.runAction(this.setFileAsVisual(entry, filePath, binding));
        }));
      }
      if (entry.extension.toLocaleLowerCase() === "md" && !this.service.isIgnoredPath(sourceFolder.path) && !this.service.isLeafNoteExempt(entry.path)) {
        menu.addItem((item) => item.setTitle(t("convertToNode")).setIcon("folder-plus").onClick(() => {
          void this.runRepair(async () => { await this.service.convertLeafNote(entry); });
        }));
        menu.addItem((item) => item.setTitle(t("setUnmanaged")).setIcon("shield-off").onClick(() => void this.setLeafUnmanaged(entry.path)));
      } else if (entry.extension.toLocaleLowerCase() === "md" && this.service.isLeafNoteExempt(entry.path)) {
        menu.addItem((item) => item.setTitle(t("manageAgain")).setIcon("shield-check").onClick(() => void this.manageLeaf(entry.path)));
      }
      menu.addSeparator();
      menu.addItem((item) => item.setTitle(t("renameFile")).setIcon("pencil").onClick(() => this.promptRenameFile(entry)));
      menu.addItem((item) => item.setTitle(t("moveFile")).setIcon("folder-input").onClick(() => this.promptMoveFile(entry)));
      menu.addItem((item) => item.setTitle(t("deleteFile")).setIcon("trash-2").setWarning(true).onClick(() => this.confirmDeleteFile(entry)));
    }
    this.app.workspace.trigger("file-menu", menu, entry, CONTENTS_MENU_SOURCE);
    this.showMenu(menu, anchor);
  }

  private async runRepair(action: () => Promise<void>): Promise<void> {
    try {
      await action();
      this.refreshVisuals();
    } catch (error) {
      new Notice(formatError(error), 8000);
    }
  }

  private runAction(operation: Promise<unknown>): void {
    void operation.catch((error: unknown) => this.reportActionError(error));
  }

  private reportActionError(error: unknown): void {
    new Notice(formatError(error), 8000);
  }

  private async setLeafUnmanaged(path: string): Promise<void> {
    if (!this.settings.leafNoteExemptions.includes(path)) this.settings.leafNoteExemptions.push(path);
    this.settings.leafNoteExemptions.sort((a, b) => a.localeCompare(b));
    await this.saveSettings();
    await this.reconcileSettingsChange();
  }

  private setFolderUnmanaged(path: string): void {
    const normalized = normalizeVaultPath(path);
    if (normalized === "" || this.settings.ignoredFolders.includes(normalized)) return;
    new ConfirmModal(this.app, t("setUnmanaged"), t("unmanageFolderConfirm", { path: normalized }), t("setUnmanaged"), false, async () => {
      if (!this.settings.ignoredFolders.includes(normalized)) this.settings.ignoredFolders.push(normalized);
      this.settings.ignoredFolders.sort((a, b) => a.localeCompare(b));
      await this.saveSettings();
      await this.reconcileSettingsChange();
    }).open();
  }

  private async manageLeaf(path: string): Promise<void> {
    const index = this.settings.leafNoteExemptions.indexOf(path);
    if (index < 0) { new Notice(t("unmanagedByRule"), 8000); return; }
    this.settings.leafNoteExemptions.splice(index, 1);
    await this.saveSettings();
    await this.reconcileSettingsChange();
  }

  private async manageFolder(path: string): Promise<void> {
    const normalized = normalizeVaultPath(path);
    const index = this.settings.ignoredFolders.indexOf(normalized);
    if (index < 0) { new Notice(t("unmanagedByRule"), 8000); return; }
    const apply = async (): Promise<void> => {
      const currentIndex = this.settings.ignoredFolders.indexOf(normalized);
      if (currentIndex >= 0) this.settings.ignoredFolders.splice(currentIndex, 1);
      await this.saveSettings();
      await this.reconcileSettingsChange();
    };
    const hiddenState = this.service.hiddenState(normalized);
    if (hiddenState.sourcePath !== null) {
      new ConfirmModal(this.app, t("manageAgain"), t("hiddenAgainOnManage", { path: hiddenState.sourcePath }), t("manageAgain"), false, apply).open();
      return;
    }
    await apply();
  }

  private remapUnmanagedPaths(entry: TAbstractFile, oldPath: string): void {
    const previous = normalizeVaultPath(oldPath);
    const next = normalizeVaultPath(entry.path);
    const recursive = entry instanceof TFolder;
    let changed = false;
    const remap = (paths: string[]): void => {
      for (const [index, path] of paths.entries()) {
        const normalized = normalizeVaultPath(path);
        if (normalized !== previous && !(recursive && normalized.startsWith(`${previous}/`))) continue;
        paths[index] = normalized === previous ? next : `${next}${normalized.slice(previous.length)}`;
        changed = true;
      }
      if (changed) paths.sort((a, b) => a.localeCompare(b));
    };
    remap(this.settings.ignoredFolders);
    remap(this.settings.leafNoteExemptions);
    if (changed) void this.saveSettings().catch((error) => this.reportReconcileError(error));
  }

  private showMenu(menu: Menu, anchor: ContentsMenuAnchor): void {
    if (isMouseEventAnchor(anchor)) {
      anchor.preventDefault();
      anchor.stopPropagation();
      menu.showAtMouseEvent(anchor);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom, width: rect.width }, anchor.ownerDocument);
  }

  private async revealEntry(entry: TAbstractFile): Promise<void> {
    const generation = this.lifecycleGeneration;
    const isCurrent = (): boolean => !this.unloaded && generation === this.lifecycleGeneration;
    if (!isCurrent()) return;
    if (!this.explorer.canReveal(entry)) {
      new Notice(t("hiddenNodeDetail"));
      return;
    }
    try {
      const revealed = await this.explorer.reveal(entry);
      if (isCurrent() && !revealed) new Notice(t("revealUnavailable"));
    } catch (error) {
      if (isCurrent()) new Notice(formatError(error), 8000);
    }
  }

  private async copyFileLink(file: TFile, sourcePath: string, ownerDocument: Document | null): Promise<void> {
    try {
      await writeClipboardText(ownerDocument, this.app.fileManager.generateMarkdownLink(file, sourcePath));
      new Notice(t("copiedLink"));
    } catch (error) {
      new Notice(formatError(error), 8000);
    }
  }

  private async setFileAsVisual(file: TFile, filePath: string, binding: VisualEditBinding): Promise<void> {
    try {
      const generation = this.lifecycleGeneration;
      if (file.path !== filePath || this.app.vault.getAbstractFileByPath(filePath) !== file) {
        throw new Error(`Image file changed before icon update: ${filePath}`);
      }
      const linkText = this.app.metadataCache.fileToLinktext(file, binding.notePath);
      await this.visuals.set(binding.folder, [`[[${linkText}]]`], binding);
      if (!this.unloaded && generation === this.lifecycleGeneration) this.refreshVisuals();
    } catch (error) {
      new Notice(formatError(error), 8000);
    }
  }

  private promptEntryAction(
    entry: TAbstractFile, label: string, initialValue: string, perform: (value: string) => Promise<unknown>,
  ): void {
    const sourcePath = entry.path;
    const generation = this.lifecycleGeneration;
    new PromptModal(this.app, label, initialValue, label, async (value) => {
      if (this.unloaded || this.lifecycleGeneration !== generation) throw new FolderNodesError("source_node_changed");
      this.service.assertEntryIdentity(entry, sourcePath, entry instanceof TFolder ? TFolder : TFile);
      await perform(value);
      this.refreshVisuals();
    }).open();
  }

  private promptRenameFile(file: TFile): void {
    this.promptEntryAction(file, t("renameFile"), file.name, (name) => this.service.renameFile(file, name));
  }

  private promptMoveFile(file: TFile): void {
    this.promptEntryAction(file, t("moveFile"), file.parent?.path ?? "",
      (targetPath) => this.service.moveFile(file, targetPath));
  }

  private confirmDeleteFile(file: TFile): void {
    const sourcePath = file.path;
    new ConfirmModal(this.app, t("deleteFile"), t("deleteFileConfirm", { path: sourcePath }), t("deleteFile"), true, async () => {
      await this.service.deleteFile(file, sourcePath);
      this.refreshVisuals();
    }).open();
  }

  private currentFolder(): TFolder | null { return this.service.folderForFile(this.app.workspace.getActiveFile()); }

  private previewSelectionCreation(editor: Editor, file: TFile | null): void {
    const selection = editor.getSelection();
    if (file === null || selection.trim() === "") return;
    const sourcePath = file.path;
    const from = { ...editor.getCursor("from") };
    const to = { ...editor.getCursor("to") };
    const originalSource = editor.getValue();
    const tableContext = classifySelectionTableContext(from, to, originalSource);
    if (tableContext === "cross-cell" || tableContext === "table-structure") {
      new Notice(t(tableContext === "cross-cell" ? "selectionCrossesTableCells" : "selectionTableSyntax"), 8000);
      return;
    }
    const tableSelection = tableContext === "single-cell" ? {
      source: originalSource, from: editor.posToOffset(from), to: editor.posToOffset(to),
    } : null;
    if (tableSelection !== null && tableSelection.source.slice(tableSelection.from, tableSelection.to) !== selection) {
      new Notice(t("errorSelectionEditorChanged"), 8000);
      return;
    }
    const folder = this.service.folderForFile(file) ?? this.app.vault.getRoot();
    const cursorLine = from.line;
    const heading = this.app.metadataCache.getFileCache(file)?.headings
      ?.filter((item) => item.position.start.line <= cursorLine)
      .at(-1)?.heading ?? "";
    let name: string;
    try {
      name = sanitizeNodeName(buildNodeName({
        selection,
        currentFile: file.basename,
        currentNode: normalizeVaultPath(folder.path) === "" ? this.app.vault.getName() : folder.name,
        currentHeading: heading,
        now: new Date(),
      }, this.settings.prefix, this.settings.suffix, formatObsidianTimestamp));
    } catch {
      new Notice(t("invalidTimestampFormat"), 8000);
      return;
    }
    const parentPath = normalizeVaultPath(folder.path);
    const alias = this.settings.addSelectionAlias ? selection.trim() : null;
    const label = selection.trim().replace(/\s+/gu, " ");
    const findSourceView = (): MarkdownView | null => findSourceEditorView(this.app, file, sourcePath, editor);
    const create = async (nodeName = name): Promise<void> => {
      const assertSelectionCurrent = (): MarkdownView => {
        if (this.unloaded) throw new FolderNodesError("selection_editor_changed");
        if (editor.getSelection() !== selection) throw new FolderNodesError("selection_changed", {}, "Selection changed after preview");
        if (file.path !== sourcePath || this.app.vault.getAbstractFileByPath(sourcePath) !== file) throw new FolderNodesError("selection_source_changed", {}, "Source note changed after preview");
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
      const note = await this.service.createNode(parentPath, nodeName, options);
      let linkDispatched = false;
      try {
        const link = prepareSelectionLink(this.app.fileManager.generateMarkdownLink(note, sourcePath, undefined, label), label, tableContext);
        if (assertSelectionCurrent() !== sourceView) throw new FolderNodesError("selection_editor_changed");
        const viewStillBound = (): boolean => !this.unloaded && findSourceView() === sourceView;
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
      } catch (error) {
        if (linkDispatched) {
          throw new FolderNodesError("created_node_retained", { paths: note.path }, "The source may still link to the new node", { cause: error });
        }
        if (note.parent !== null) {
          try { await this.service.rollbackCreatedNode(note); }
          catch (rollbackError) {
            throw new AggregateError([error, rollbackError], "Selection replacement failed and the new node could not be rolled back", { cause: error });
          }
        }
        throw error;
      }
      try { await this.app.workspace.getLeaf(false).openFile(note); }
      catch (error) { new Notice(formatError(error), 8000); }
      this.refreshVisuals();
    };
    if (this.settings.confirmSelectionCreation) {
      new SelectionCreateModal(this.app, { parentPath, nodeName: name, alias }, create).open();
    } else this.runAction(create());
  }

  private promptRenameCurrent(): void { const folder = this.currentFolder(); if (folder !== null && normalizeVaultPath(folder.path) !== "") this.promptRename(folder); }
  private promptMoveCurrent(): void { const folder = this.currentFolder(); if (folder !== null && normalizeVaultPath(folder.path) !== "") this.promptMove(folder); }
  private promptMergeCurrent(): void { const folder = this.currentFolder(); if (folder !== null && normalizeVaultPath(folder.path) !== "") this.promptMerge(folder); }

  private promptRename(folder: TFolder): void {
    this.promptEntryAction(folder, t("rename"), folder.name, (name) => this.service.renameNode(folder, name));
  }

  private promptMove(folder: TFolder): void {
    this.promptEntryAction(folder, t("move"), folder.parent?.path ?? "",
      (targetPath) => this.service.moveNode(folder, targetPath));
  }

  private promptMerge(folder: TFolder): void {
    this.promptEntryAction(folder, t("merge"), "", (targetPath) => {
      const target = this.service.getFolder(targetPath);
      if (target === null) throw new Error(`Unknown target node: ${targetPath}`);
      return this.service.mergeNode(folder, target);
    });
  }

  private confirmDelete(folder: TFolder): void {
    const sourcePath = folder.path;
    new ConfirmModal(this.app, t("deleteNodeSubtree"), t("deleteNodeConfirm", { path: sourcePath }), t("delete"), true, async () => {
      await this.service.deleteNode(folder, sourcePath);
      this.refreshVisuals();
    }).open();
  }

  private async reorderCurrent(delta: -1 | 1): Promise<void> {
    const folder = this.currentFolder();
    if (folder !== null && normalizeVaultPath(folder.path) !== "") {
      await this.service.reorder(folder, delta);
      this.refreshVisuals();
    }
  }

  private async openContents(folder = this.currentFolder()): Promise<void> {
    const leaf = this.app.workspace.getLeavesOfType(CONTENTS_VIEW_TYPE)[0] ?? this.app.workspace.getRightLeaf(false);
    if (leaf === null) return;
    await leaf.setViewState({ type: CONTENTS_VIEW_TYPE, active: true });
    if (leaf.view instanceof FolderNodeContentsView) leaf.view.setFolder(folder?.path ?? "");
    await this.app.workspace.revealLeaf(leaf);
  }

  private updateContentsView(): void {
    if (this.app.workspace.getActiveViewOfType(FolderNodeContentsView) !== null) return;
    const folder = this.currentFolder();
    for (const leaf of this.app.workspace.getLeavesOfType(CONTENTS_VIEW_TYPE)) {
      if (leaf.view instanceof FolderNodeContentsView) leaf.view.setFolder(folder?.path ?? "");
    }
  }

  private applyRefresh(batch: RefreshBatch): void {
    const contentsOnly = batch.reasons.size === 1 && batch.reasons.has("album");
    const explorerAffected = batch.full || !contentsOnly && [...batch.paths].some((path) =>
      isCanonicalNodeNote(path, this.service.rootNotePath()) || this.service.getFolder(path) !== null);
    if (explorerAffected) this.explorer.refresh();
    else if (batch.reasons.has("active-leaf")) this.explorer.refreshActiveState();
    for (const leaf of this.app.workspace.getLeavesOfType(CONTENTS_VIEW_TYPE)) {
      if (leaf.view instanceof FolderNodeContentsView) leaf.view.refresh(batch.full ? undefined : batch.paths);
    }
    if (!contentsOnly) this.refreshExtensionViews(batch);
  }

  protected refreshExtensionViews(batch: RefreshBatch): void {
    void batch;
  }
}

function isMouseEventAnchor(anchor: ContentsMenuAnchor): anchor is MouseEvent {
  return typeof (anchor as MouseEvent).clientX === "number" && typeof (anchor as MouseEvent).preventDefault === "function";
}
