import {
  ItemView,
  Menu,
  Notice,
  Scope,
  setIcon,
  setTooltip,
  WorkspaceLeaf,
  type TFile,
  type TFolder,
  type ViewStateResult,
} from "obsidian";

import type { NodeGraphIndexSnapshot } from "../core/node-graph-index-snapshot";
import { graphActivationChord, graphHandleClickAllowed } from "../core/node-graph-keyboard";
import { refreshItemViewTitle } from "./item-view-title";

import {
  nodeGraphSiblingCardWidths,
  nodeGraphCardHeight,
  nodeGraphExpansionHandleWidth,
  NODE_GRAPH_CARD_HANDLE_WIDTH,
  NODE_GRAPH_CARD_TOUCH_HANDLE_WIDTH,
  NODE_GRAPH_CARD_WIDTH_REGULAR,
} from "../core/node-graph-card-width";
import {
  defaultNodeGraphCamera,
  fitNodeGraphCamera,
  layoutNodeGraph3D,
  panNodeGraphCamera,
  projectNodeGraph3D,
  rotateNodeGraphCamera,
  zoomNodeGraphCameraAt,
  type NodeGraphCamera,
  type NodeGraphPoint3D,
  type NodeGraphProjectedPoint,
} from "../core/node-graph-3d";
import { shouldUseNodeGraphCanvas, zoomNodeGraphCanvasCamera, type NodeGraphCanvasCamera } from "../core/node-graph-canvas";
import { nodeGraphDomViewport } from "../core/node-graph-dom-viewport";
import {
  nodeGraphBoxFromCenter,
  nodeGraphBoxFromTopLeft,
  nodeGraphCubicPath,
  nodeGraphLinkGeometry,
  nodeGraphQuadraticPath,
  nodeGraphStructureGeometry,
} from "../core/node-graph-geometry";
import { fitNodeGraphViewport, layoutNodeGraphForest, type NodeGraphLayout, type NodeGraphTree } from "../core/node-graph-layout";
import {
  buildNodeGraphModelFromNodes,
  edgesForShowLinks,
  nodeGraphFocusContextIds,
  type NodeGraphModel,
  type NodeGraphModelEdge,
} from "../core/node-graph-model";
import {
  GLOBAL_NODE_GRAPH_SCOPE,
  isWithin,
  normalizeNodeGraphScope,
  type NodeGraphScope,
} from "../core/node-graph-scope";
import { childVaultPath, normalizeVaultPath } from "../core/paths";
import { gapAfter, gapBefore, insertionMarker, isGapVisible, type PlacementIntent, type PlacementPreview } from "../core/placement";
import { PlacementSession } from "../core/placement-session";
import { summarizeNodeGraphSearch, type NodeGraphSearchSummary } from "../core/node-graph-search";
import {
  captureNodeGraphSearchSnapshot,
  createNodeGraphExpansionSession,
  expandNodeGraphAncestors,
  nodeGraphExpansionForScope,
  nodeGraphScopeKey,
  nodeGraphStructuralScopeIds,
  nodeGraphShowLinksFromPersistedState,
  restoreNodeGraphSearchSnapshot,
  setNodeGraphBranch,
  setNodeGraphRangeDepth,
  toggleNodeGraphBranch,
  toggleNodeGraphNode,
  withNodeGraphExpansion,
  type NodeGraphExpansionSession,
  type NodeGraphExpansionState,
  type NodeGraphRangeDepth,
  type NodeGraphSearchSnapshot,
} from "../core/node-graph-state";
import { createNodeGraphTopology, type NodeGraphTopology } from "../core/node-graph-topology";
import { buildNodeGraphVisibleScene, estimateNodeGraphRangeNodeCount } from "../core/node-graph-visible";
import type { ChildOrderRecord, NodeGraphDimension, NodeGraphSettings } from "../core/types";
import { renderVisual } from "../presentation/render-visual";
import { DEFAULT_NODE_GRAPH_SETTINGS } from "../shared/settings";
import { formatError, interfaceTextDirection, resolvedLanguage, t } from "./i18n";
import { ConfirmModal } from "./prompt-modal";
import { observeNodeGraphDomViewport } from "./node-graph-dom-viewport";
import { describeGraphButton, renderNodeGraphToolbar, updateNodeGraphSearchResults, updateNodeGraphToolbar, type NodeGraphToolbarLabels, type NodeGraphToolbarModel, type NodeGraphToolbarSearchResults } from "./node-graph-toolbar";
import {
  NodeGraphCanvasRenderer,
  type NodeGraphCanvasRecord,
  type NodeGraphCanvasViewportState,
} from "./node-graph-canvas-renderer";

interface NodeGraphService {
  openFolderNode(path: string, newLeaf?: boolean): Promise<void>;
}

interface GraphRecord extends NodeGraphCanvasRecord {
  readonly boundary: boolean;
  readonly notePath: string | null;
  readonly parentPath: string | null;
}

interface GraphData {
  readonly layout: NodeGraphLayout;
  readonly records: ReadonlyMap<string, GraphRecord>;
  readonly model: NodeGraphModel;
  readonly points3D: readonly NodeGraphPoint3D[];
}

interface NodeGraphDom2DViewportState {
  readonly canvasLeft: string;
  readonly canvasTop: string;
  readonly canvasTransform: string;
  readonly scrollLeft: number;
  readonly scrollTop: number;
  readonly stageHeight: string;
  readonly stageWidth: string;
}

interface NodeGraphViewportState {
  readonly canvas: NodeGraphCanvasViewportState | null;
  readonly dimension: NodeGraphDimension;
  readonly dom2D: NodeGraphDom2DViewportState | null;
  readonly view3D: NodeGraphCamera;
}

export interface NodeGraphViewOptions {
  readonly getIndexSnapshot: () => NodeGraphIndexSnapshot;
  readonly getSettings?: () => NodeGraphSettings;
  readonly placement?: NodeGraphPlacementService;
  readonly onMoveMenu?: (anchor: HTMLElement, path: string) => void;
  readonly onNodeMenu?: (event: MouseEvent, path: string, contribute?: (menu: Menu) => void) => void;
}

interface NodeGraphPlacementService {
  children(path: string): readonly ChildOrderRecord[];
  getCanonicalFile(path: string): TFile | null;
  getFolder(path: string): TFolder | null;
  isNodeVisible(path: string): boolean;
  placeNode(folder: TFolder, intent: PlacementIntent, stillAllowed: () => boolean): Promise<unknown>;
  previewPlacement(sourcePath: string, intent: PlacementIntent): PlacementPreview;
}

type GraphPlacementDrag = {
  readonly source: TFolder;
  readonly sourcePath: string;
  readonly parent: TFolder;
  readonly session: PlacementSession<TFolder>;
};
type GraphDropZone = "before" | "into" | "after";
type GraphDropMarker = { readonly element: HTMLElement; readonly zone: GraphDropZone };
type GraphDropCandidate =
  | { readonly kind: "blocked"; readonly message: string }
  | { readonly kind: "ready"; readonly intent: PlacementIntent; readonly marker: HTMLElement; readonly zone: GraphDropZone;
      readonly changesParent: boolean; readonly parentPath: string };

type GraphDrag = {
  readonly pointerId: number;
  readonly pan: boolean;
  x: number;
  y: number;
};

type GraphPointer = {
  readonly pan: boolean;
  readonly pointerType: string;
  x: number;
  y: number;
};

export const NODE_GRAPH_VIEW_TYPE = "folder-nodes-node-graph";
const NODE_GRAPH_DOM_MIN_SCALE = 0.65;
const NODE_GRAPH_DOM_MIN_2D_SCALE = 0.65;
const NODE_GRAPH_DENSE_3D_THRESHOLD = 24;
const NODE_GRAPH_DENSE_3D_FIT_SCALE = 0.16;
const NODE_GRAPH_MOUSE_PRESS_SLOP = 4;
const NODE_GRAPH_TOUCH_PRESS_SLOP = 8;
const NODE_GRAPH_ZOOM_STEP = 1.2;
const NODE_GRAPH_MIN_INTERACTIVE_2D_SCALE = 0.38;

export class FolderNodeGraphView extends ItemView {
  private cardHandleWidth = NODE_GRAPH_CARD_HANDLE_WIDTH;
  private focusPath: string | null = null;
  private showLinks = false;
  private dimension: NodeGraphDimension;
  private graphScope: NodeGraphScope = GLOBAL_NODE_GRAPH_SCOPE;
  private camera: NodeGraphCamera = defaultNodeGraphCamera();
  private drag: GraphDrag | null = null;
  private rearranging = false;
  private placementDrag: GraphPlacementDrag | null = null;
  private placementMarker: GraphDropMarker | null = null;
  private placementModal: ConfirmModal | null = null;
  private readonly pointers = new Map<number, GraphPointer>();
  private readonly nodeElements = new Map<string, HTMLElement>();
  private projected3D = new Map<string, NodeGraphProjectedPoint>();
  private threeDPoints: readonly NodeGraphPoint3D[] = [];
  private threeDCanvas: HTMLElement | null = null;
  private threeDSurface: HTMLElement | null = null;
  private threeDSvg: SVGSVGElement | null = null;
  private threeDViewport: { width: number; height: number } | null = null;
  private canvasRenderer: NodeGraphCanvasRenderer | null = null;
  private keyScopeActive = false;
  private displayGraphData: GraphData | null = null;
  private indexSnapshot: NodeGraphIndexSnapshot | null = null;
  private topology: NodeGraphTopology | null = null;
  private topologyRevision: number | null = null;
  private structuralScopeIds: ReadonlySet<string> = new Set();
  private structuralScopeIdentity = "";
  private expansionSession: NodeGraphExpansionSession = createNodeGraphExpansionSession();
  private currentExpansion: NodeGraphExpansionState = { expandedIds: new Set() };
  private searchSnapshot: NodeGraphSearchSnapshot<NodeGraphViewportState> | null = null;
  private denseThreeD = false;
  private graphDataGeneration = 0;
  private refreshGeneration = 0;
  private refreshTimer: number | null = null;
  private searchQuery = "";
  private searchPreviewPath: string | null = null;
  private pendingFocusReveal = false;
  private disconnectDomViewport: (() => void) | null = null;
  private disconnectViewportButtons: (() => void) | null = null;
  private searchResultsCache: {
    readonly generation: number;
    readonly query: string;
    readonly summary: NodeGraphSearchSummary;
  } | null = null;

  public constructor(
    leaf: WorkspaceLeaf,
    private readonly service: NodeGraphService,
    private readonly options: NodeGraphViewOptions,
  ) {
    super(leaf);
    this.scope = new Scope(this.app?.scope);
    // A catch-all handler can decline to the parent scope. A specific matching
    // key binding would swallow the host shortcut even when its callback declines.
    this.scope.register(null, null, (event) => this.handleScopeKey(event));
    const settings = this.settings();
    this.dimension = settings.defaultDimension;
  }

  public override getViewType(): string { return NODE_GRAPH_VIEW_TYPE; }
  public override getDisplayText(): string { return label("nodeGraph"); }
  public override getIcon(): string { return "git-fork"; }
  public override async onOpen(): Promise<void> {
    this.keyScopeActive = true;
    this.disconnectDomViewport?.();
    this.disconnectDomViewport = observeNodeGraphDomViewport(this.contentEl);
    this.render();
  }
  public override getState(): Record<string, unknown> {
    return { dimension: this.dimension, focus: this.focusPath, scope: this.graphScope, showLinks: this.showLinks };
  }
  public override async setState(state: unknown, _result: ViewStateResult): Promise<void> {
    if (typeof state === "object" && state !== null) {
      const input = state as {
        readonly dimension?: unknown;
        readonly focus?: unknown;
        readonly relationMode?: unknown;
        readonly scope?: unknown;
        readonly showLinks?: unknown;
      };
      if (input.dimension === "2d" || input.dimension === "3d") this.dimension = input.dimension;
      this.showLinks = nodeGraphShowLinksFromPersistedState(input);
      this.graphScope = normalizeNodeGraphScope(input.scope);
      this.focusPath = typeof input.focus === "string"
        ? normalizeVaultPath(input.focus)
        : this.graphScope.mode === "global" ? null : this.graphScope.rootPath;
      this.pendingFocusReveal = this.focusPath !== null;
    }
    if (this.contentEl.isConnected) this.render();
  }
  public override onResize(): void {
    if (this.cardHandleWidth !== this.currentCardHandleWidth()) {
      this.render();
      return;
    }
    this.canvasRenderer?.resize();
    this.resize3DViewport();
  }
  public override async onClose(): Promise<void> {
    this.keyScopeActive = false;
    this.stopRearranging();
    this.disconnectDomViewport?.();
    this.disconnectDomViewport = null;
    this.disconnectViewportButtons?.();
    this.disconnectViewportButtons = null;
    this.refreshGeneration += 1;
    if (this.refreshTimer !== null) {
      (this.contentEl.ownerDocument.defaultView ?? window).clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    this.canvasRenderer?.destroy();
    this.canvasRenderer = null;
    this.displayGraphData = null;
    this.indexSnapshot = null;
    this.topology = null;
    this.topologyRevision = null;
    this.structuralScopeIds = new Set();
    this.structuralScopeIdentity = "";
    this.nodeElements.clear();
    this.projected3D.clear();
    this.threeDPoints = [];
    this.threeDCanvas = null;
    this.threeDSurface = null;
    this.threeDSvg = null;
    this.threeDViewport = null;
    this.drag = null;
    this.pointers.clear();
    this.expansionSession = createNodeGraphExpansionSession();
    this.currentExpansion = { expandedIds: new Set() };
    this.searchSnapshot = null;
    this.searchResultsCache = null;
    this.searchQuery = "";
    this.searchPreviewPath = null;
    this.pendingFocusReveal = false;
    this.contentEl.empty();
  }

  public setFocus(path: string | null): void {
    const nextFocus = path === null ? null : normalizeVaultPath(path);
    const focusChanged = nextFocus !== this.focusPath;
    this.focusPath = nextFocus;
    if (focusChanged) this.markWorkspaceStateDirty();
    if (nextFocus !== null && !this.displayGraphData?.records.has(nextFocus)) {
      this.pendingFocusReveal = true;
      if (this.displayGraphData === null) return;
      this.render();
    }
    if (this.canvasRenderer !== null) this.canvasRenderer.setFocus(this.focusPath, true);
    else if (this.dimension === "3d" && this.focusPath !== null) this.center3DOnFocus();
    else this.applyFocus(true);
    this.applyNeighborhood();
    this.updateSelectionControls();
  }

  private handleScopeKey(event: KeyboardEvent): false | undefined {
    if (!this.keyScopeActive || !this.contentEl.isConnected || event.defaultPrevented) return;
    const active = this.contentEl.ownerDocument.activeElement;
    if (event.key === "Escape" && !event.isComposing && Reflect.get(event, "keyCode") !== 229 && this.rearranging && this.contentEl.contains(active)
      && !active?.closest(".folder-nodes-node-graph-search")) {
      this.stopRearranging();
      this.render();
      this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-rearrange")?.focus();
      return false;
    }
    if (event.key !== "Enter") return;
    const chord = graphActivationChord(event);
    if (chord === "branch") {
      if (this.canvasRenderer?.handleScopeToggle(event)) return false;
      const handle = this.contentEl.ownerDocument.activeElement?.closest<HTMLElement>(".folder-nodes-node-graph-node-expand-handle");
      if (handle === null || handle === undefined || !this.contentEl.contains(handle)) return;
      const path = handle.closest<HTMLElement>("[data-node-path]")?.dataset.nodePath;
      if (path === undefined || !this.displayGraphData?.records.has(path)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !event.isComposing) this.toggleExpansion(path, true);
      return false;
    }
    if (chord !== "mod") return;
    if (this.canvasRenderer?.handleScopeOpen(event)) return false;
    const body = this.contentEl.ownerDocument.activeElement?.closest<HTMLElement>(".folder-nodes-node-graph-node-body");
    if (body === null || body === undefined || !this.contentEl.contains(body)) return;
    const path = body.closest<HTMLElement>("[data-node-path]")?.dataset.nodePath;
    if (path === undefined || !this.displayGraphData?.records.has(path)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat && !event.isComposing) void this.service.openFolderNode(path, true);
    return false;
  }

  public setGraphScope(scope: NodeGraphScope): void {
    const normalized = normalizeNodeGraphScope(scope);
    if (JSON.stringify(normalized) === JSON.stringify(this.graphScope)) return;
    const restoredSearch = this.searchSnapshot === null
      ? null
      : restoreNodeGraphSearchSnapshot(this.searchSnapshot, this.graphScope);
    if (restoredSearch !== null) {
      this.currentExpansion = restoredSearch.expansion;
      this.expansionSession = withNodeGraphExpansion(
        this.expansionSession,
        this.graphScope,
        restoredSearch.expansion,
      );
      this.focusPath = restoredSearch.focusId;
      this.camera = { ...restoredSearch.camera.view3D };
    }
    this.graphScope = normalized;
    this.searchQuery = "";
    this.searchSnapshot = null;
    this.searchPreviewPath = null;
    this.displayGraphData = null;
    if (normalized.mode !== "global") this.focusPath = normalized.rootPath;
    this.markWorkspaceStateDirty();
    this.render();
  }

  public remapPathState(oldPath: string, newPath: string): void {
    const previous = normalizeVaultPath(oldPath);
    const next = normalizeVaultPath(newPath);
    if (previous === next) return;
    const serializedBefore = JSON.stringify(this.getState());
    const remap = (path: string): string => remapNodeGraphPath(path, previous, next);
    if (this.focusPath !== null) this.focusPath = remap(this.focusPath);
    if (this.searchPreviewPath !== null) this.searchPreviewPath = remap(this.searchPreviewPath);
    if (this.graphScope.mode !== "global") {
      this.graphScope = { ...this.graphScope, rootPath: remap(this.graphScope.rootPath) };
    }
    this.currentExpansion = remapNodeGraphExpansion(this.currentExpansion, remap);
    this.expansionSession = remapNodeGraphExpansionSession(this.expansionSession, remap);
    if (this.searchSnapshot !== null) {
      this.searchSnapshot = {
        ...this.searchSnapshot,
        expansion: remapNodeGraphExpansion(this.searchSnapshot.expansion, remap),
        focusId: this.searchSnapshot.focusId === null ? null : remap(this.searchSnapshot.focusId),
        scopeKey: remapNodeGraphScopeKey(this.searchSnapshot.scopeKey, remap),
      };
    }
    if (JSON.stringify(this.getState()) !== serializedBefore) this.markWorkspaceStateDirty();
  }

  public removePathState(path: string): void {
    const serializedBefore = JSON.stringify(this.getState());
    const removed = normalizeVaultPath(path);
    const retained = (candidate: string): boolean => !isWithin(candidate, removed);
    if (this.focusPath !== null && !retained(this.focusPath)) this.focusPath = null;
    if (this.searchPreviewPath !== null && !retained(this.searchPreviewPath)) this.searchPreviewPath = null;
    const scopeRemoved = this.graphScope.mode !== "global" && !retained(this.graphScope.rootPath);
    if (scopeRemoved) this.graphScope = GLOBAL_NODE_GRAPH_SCOPE;
    this.currentExpansion = filterNodeGraphExpansion(this.currentExpansion, retained);
    this.expansionSession = filterNodeGraphExpansionSession(this.expansionSession, retained);
    if (this.searchSnapshot !== null) {
      const snapshotRoot = nodeGraphScopeKeyRoot(this.searchSnapshot.scopeKey);
      const snapshotScopeRemoved = snapshotRoot !== null && !retained(snapshotRoot);
      if (scopeRemoved || snapshotScopeRemoved) {
        this.searchQuery = "";
        this.searchSnapshot = null;
        this.searchPreviewPath = null;
      } else {
        this.searchSnapshot = {
          ...this.searchSnapshot,
          expansion: filterNodeGraphExpansion(this.searchSnapshot.expansion, retained),
          focusId: this.searchSnapshot.focusId === null || retained(this.searchSnapshot.focusId)
            ? this.searchSnapshot.focusId
            : null,
        };
      }
    }
    if (JSON.stringify(this.getState()) !== serializedBefore) this.markWorkspaceStateDirty();
  }

  public async refreshLocalizedTitle(): Promise<void> {
    const viewport = this.captureViewportState();
    await this.leaf.setViewState(this.leaf.getViewState(), this.leaf.getEphemeralState());
    refreshItemViewTitle(this);
    this.restoreViewportState(viewport);
  }

  public refresh(): void {
    const generation = ++this.refreshGeneration;
    const ownerWindow = this.contentEl.ownerDocument.defaultView ?? window;
    if (this.refreshTimer !== null) ownerWindow.clearTimeout(this.refreshTimer);
    this.refreshTimer = ownerWindow.setTimeout(() => {
      this.refreshTimer = null;
      if (generation !== this.refreshGeneration) return;
      const viewport = this.captureViewportState();
      this.indexSnapshot = null;
      this.displayGraphData = null;
      this.render();
      this.restoreViewportState(viewport);
    }, 50);
  }

  private render(): void {
    const retainedToolbar = this.settings().enabled
      ? this.contentEl.querySelector<HTMLElement>(":scope > .folder-nodes-node-graph-controls > .folder-nodes-node-graph-toolbar")
      : null;
    const retainedControls = retainedToolbar?.parentElement ?? null;
    this.disconnectViewportButtons?.();
    this.disconnectViewportButtons = null;
    this.clearPlacementDrag();
    this.cardHandleWidth = this.currentCardHandleWidth();
    this.contentEl.style.setProperty("--folder-nodes-node-graph-handle-width", `${this.cardHandleWidth}px`);
    this.canvasRenderer?.destroy();
    this.canvasRenderer = null;
    this.displayGraphData = null;
    this.denseThreeD = false;
    this.nodeElements.clear();
    this.projected3D.clear();
    this.threeDPoints = [];
    this.threeDCanvas = null;
    this.threeDSurface = null;
    this.threeDSvg = null;
    this.threeDViewport = null;
    this.drag = null;
    this.pointers.clear();
    if (retainedControls === null) this.contentEl.empty();
    else for (const child of [...this.contentEl.children]) {
      if (child !== retainedControls) child.remove();
    }
    this.contentEl.lang = resolvedLanguage();
    this.contentEl.addClass("folder-nodes-node-graph-view");
    this.contentEl.removeClass("is-canvas-graph");
    this.contentEl.toggleClass("is-3d", this.dimension === "3d");
    this.contentEl.toggleClass("is-top-to-bottom", this.settings().layoutDirection === "top-to-bottom");

    if (!this.settings().enabled) {
      this.stopRearranging();
      this.contentEl.createDiv({ cls: "folder-nodes-node-graph-disabled", text: label("disabledGraph"), attr: { dir: interfaceTextDirection(), role: "status" } });
      return;
    }

    const sourceData = this.buildGraphData();
    const data = sourceData;
    this.displayGraphData = data;
    const results = this.searchSummary();
    this.searchPreviewPath = results.matches[this.searchResultIndex(results)]?.path ?? null;
    this.contentEl.style.setProperty("--folder-nodes-node-graph-card-height", `${data.layout.nodeHeight}px`);
    this.denseThreeD = this.dimension === "3d" && data.model.nodes.length > NODE_GRAPH_DENSE_3D_THRESHOLD;
    this.contentEl.toggleClass("is-dense-3d", this.denseThreeD);
    const toolbar = retainedToolbar ?? this.renderToolbar();
    toolbar.dir = interfaceTextDirection();
    if (retainedToolbar !== null) {
      updateNodeGraphToolbar(retainedToolbar, this.toolbarModel(), this.toolbarLabels());
    }
    this.updateSelectionControls();
    const surface = this.contentEl.createDiv({ cls: "folder-nodes-node-graph-scroll" });
    const visibleEdgeCount = edgesForShowLinks(data.model, this.showLinks).length;
    const usesCanvas = shouldUseNodeGraphCanvas(data.model.nodes.length, visibleEdgeCount, this.settings().largeGraphThreshold);
    const canRearrange = this.dimension === "2d" && !usesCanvas && this.options.placement !== undefined;
    if (!canRearrange) this.stopRearranging();
    this.updateRearrangeButton(toolbar, canRearrange);
    if (usesCanvas) {
      this.renderCanvas(surface, data);
    }
    else if (this.dimension === "2d") this.render2D(surface, data);
    else this.render3D(surface, data);
    if (this.canvasRenderer === null) this.applyFocus(this.dimension === "2d");
    this.highlightSearch();
    this.applyNeighborhood();
    if (this.searchQuery.trim() !== "") this.centerSearchPreview();
  }

  private updateRearrangeButton(toolbar: HTMLElement, available: boolean): void {
    let button = toolbar.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-rearrange");
    const group = toolbar.parentElement;
    let status = group?.querySelector<HTMLElement>(".folder-nodes-node-graph-placement-status") ?? null;
    if (!available) {
      button?.remove();
      status?.remove();
      return;
    }
    if (button === null) {
      const controls = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-toolbar-primary") ?? toolbar;
      button = controls.createEl("button", { cls: "folder-nodes-node-graph-rearrange", attr: { type: "button" } });
      button.addEventListener("click", () => {
        const viewport = this.captureViewportState();
        if (this.rearranging) this.stopRearranging();
        else this.rearranging = true;
        this.render();
        this.restoreViewportState(viewport);
      });
    }
    button.setText(t(this.rearranging ? "nodeGraphFinishRearranging" : "nodeGraphRearrange"));
    button.setAttribute("aria-pressed", String(this.rearranging));
    button.toggleClass("is-active", this.rearranging);
    if (this.rearranging && status === null) {
      status = group?.createDiv({ cls: "folder-nodes-node-graph-placement-status", attr: { role: "status" } }) ?? null;
    }
    if (!this.rearranging) status?.remove();
    this.updatePlacementStatus();
  }

  private stopRearranging(): void {
    this.rearranging = false;
    this.clearPlacementDrag();
    this.placementModal?.close();
    this.placementModal = null;
  }

  private clearPlacementMarker(message?: string): void {
    if (this.placementMarker !== null) this.placementMarker.element.removeClass(`folder-nodes-drop-${this.placementMarker.zone}`);
    this.placementMarker = null;
    this.updatePlacementStatus(message);
  }

  private updatePlacementStatus(message?: string): void {
    const status = this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-placement-status");
    if (status === null) return;
    const marker = this.placementMarker;
    const text = message ?? (marker === null
      ? t(this.settings().allowNodeReparenting ? "nodeGraphRearrangeWithMoveHint" : "nodeGraphRearrangeHint")
      : this.placementDescription(marker.element, marker.zone));
    if (status.textContent !== text) status.setText(text);
    status.toggleClass("is-error", message !== undefined);
    status.title = text;
  }

  private placementDescription(element: HTMLElement, zone: GraphDropZone): string {
    const path = element.dataset.nodePath ?? "";
    const target = path === "" ? this.displayGraphData?.records.get(path)?.label ?? "/" : path;
    const key = zone === "before" ? "nodeGraphDropBefore" : zone === "after" ? "nodeGraphDropAfter" : "nodeGraphDropInto";
    return t(key, { target });
  }

  private clearPlacementDrag(): void {
    this.clearPlacementMarker();
    this.placementDrag = null;
  }

  private bindNodePlacement(node: HTMLElement, body: HTMLButtonElement, record: GraphRecord): void {
    const service = this.options.placement;
    if (!this.rearranging || service === undefined || record.boundary) return;

    const sourceEligible = record.path !== "" && record.notePath !== null;
    if (sourceEligible) body.setAttribute("draggable", "true");
    body.addEventListener("dragstart", (event) => {
      const source = service.getFolder(record.path);
      if (!this.rearranging || !sourceEligible || source?.parent == null
        || service.getCanonicalFile(record.path) === null) {
        event.preventDefault();
        return;
      }
      const session = new PlacementSession((path) => service.getFolder(path));
      session.start(source);
      this.placementDrag = { source, sourcePath: source.path, parent: source.parent, session };
      event.dataTransfer?.setData("application/x-folder-nodes-graph", record.path);
      if (event.dataTransfer != null) event.dataTransfer.effectAllowed = "move";
    });
    body.addEventListener("dragend", () => this.clearPlacementDrag());
    node.addEventListener("dragleave", (event) => {
      if (node.contains(event.relatedTarget as Node | null)) return;
      this.clearPlacementMarker();
    });
    node.addEventListener("dragover", (event) => {
      const drag = this.placementDrag;
      if (drag === null) return;
      event.preventDefault();
      event.stopPropagation();
      const candidate = this.graphPlacementCandidate(drag, node, record.path, event);
      const ready = candidate?.kind === "ready" && drag.session.continuePreview(candidate.intent);
      if (event.dataTransfer != null) event.dataTransfer.dropEffect = ready ? "move" : "none";
      if (!ready) {
        this.clearPlacementMarker(candidate?.kind === "blocked" ? candidate.message
          : candidate?.kind === "ready" ? t("errorStalePlacement") : undefined);
        return;
      }
      if (this.placementMarker?.element === candidate.marker && this.placementMarker.zone === candidate.zone) return;
      this.placementMarker?.element.removeClass(`folder-nodes-drop-${this.placementMarker.zone}`);
      this.placementMarker = { element: candidate.marker, zone: candidate.zone };
      candidate.marker.addClass(`folder-nodes-drop-${candidate.zone}`);
      this.updatePlacementStatus();
    });
    node.addEventListener("drop", (event) => {
      const drag = this.placementDrag;
      if (drag === null) return;
      event.preventDefault();
      event.stopPropagation();
      const candidate = this.graphPlacementCandidate(drag, node, record.path, event);
      const wasPreviewed = candidate?.kind === "ready"
        && this.placementMarker?.element === candidate.marker && this.placementMarker.zone === candidate.zone;
      this.clearPlacementDrag();
      if (candidate?.kind === "blocked") {
        new Notice(candidate.message);
        return;
      }
      if (candidate === null) return;
      if (!wasPreviewed || drag.session.commit(candidate.intent) === null) {
        new Notice(t("errorStalePlacement"));
        return;
      }
      const stillAllowed = (): boolean => this.keyScopeActive && this.rearranging
        && this.settings().enabled
        && drag.source.parent === drag.parent
        && (!candidate.changesParent || this.settings().allowNodeReparenting)
        && drag.session.commit(candidate.intent) !== null
        && this.placementVisible(drag.sourcePath, record.path, candidate.intent, service);
      const commit = async (): Promise<void> => {
        if (!stillAllowed()) throw new Error("The insertion position is stale; retry the drag");
        await service.placeNode(drag.source, candidate.intent, stillAllowed);
      };
      if (!candidate.changesParent) {
        void commit().catch((error: unknown) => new Notice(formatError(error)));
        return;
      }
      const destination = childVaultPath(candidate.parentPath, drag.source.name);
      this.placementModal?.close();
      const preview = t("nodeGraphReparentPreview", { source: drag.sourcePath, destination });
      const message = candidate.zone === "into" ? preview : `${preview} ${this.placementDescription(candidate.marker, candidate.zone)}`;
      this.placementModal = new ConfirmModal(this.app, t("nodeGraphRearrange"), message, t("confirm"), false, commit);
      this.placementModal.open();
    });
  }

  private graphPlacementCandidate(drag: GraphPlacementDrag, node: HTMLElement, path: string, event: DragEvent): GraphDropCandidate | null {
    const service = this.options.placement;
    if (service === undefined || !this.rearranging || path === drag.sourcePath) return null;
    if (drag.source.parent !== drag.parent) return { kind: "blocked", message: t("errorStalePlacement") };
    const target = service.getFolder(path);
    if (target === null) return { kind: "blocked", message: t("errorUnknownTarget", { path }) };
    const bounds = node.getBoundingClientRect();
    const ratio = this.settings().layoutDirection === "top-to-bottom"
      ? (event.clientX - bounds.left) / bounds.width
      : (event.clientY - bounds.top) / bounds.height;
    const zone = ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "into";
    const parent = zone === "into" ? target : target.parent;
    if (parent === null) return { kind: "blocked", message: t("errorInvalidDropTarget") };
    const changesParent = parent !== drag.parent;
    if (changesParent && !this.settings().allowNodeReparenting) {
      return { kind: "blocked", message: t("nodeGraphRearrangeHint") };
    }
    const parentPath = normalizeVaultPath(parent.path);
    let intent: PlacementIntent;
    if (zone === "into") intent = { kind: "move-into", parentPath };
    else {
      const paths = service.children(parentPath).map(({ childPath }) => childPath).filter((childPath) => childPath !== drag.sourcePath);
      if (!paths.includes(path)) return { kind: "blocked", message: t("errorInvalidDropTarget") };
      intent = { kind: "insert", gap: (zone === "before" ? gapBefore : gapAfter)(paths, path, parentPath) };
    }
    const preview = service.previewPlacement(drag.sourcePath, intent);
    if (preview.kind === "noop") return null;
    if (preview.kind === "blocked") return { kind: "blocked", message: formatError(new Error(preview.reason)) };
    if (!this.placementVisible(drag.sourcePath, path, preview.intent, service)) return { kind: "blocked", message: t("errorHiddenGap") };
    if (preview.intent.kind === "move-into") return { kind: "ready", intent: preview.intent, marker: node, zone: "into", changesParent, parentPath };
    const insertion = insertionMarker(preview.intent.gap);
    const marker = insertion === null ? undefined : this.nodeElements.get(insertion.path);
    if (insertion === null || marker === undefined) return { kind: "blocked", message: t("errorHiddenGap") };
    return { kind: "ready", intent: preview.intent, marker, zone: insertion.edge, changesParent, parentPath };
  }

  private placementVisible(sourcePath: string, targetPath: string, intent: PlacementIntent, service: NodeGraphPlacementService): boolean {
    const records = this.displayGraphData?.records;
    if (records?.get(sourcePath)?.boundary !== false || records.get(targetPath)?.boundary !== false) return false;
    if (!service.isNodeVisible(sourcePath) || !service.isNodeVisible(targetPath)) return false;
    return intent.kind === "move-into" || isGapVisible(intent.gap, (path) =>
      path === targetPath || (this.nodeElements.has(path) && service.isNodeVisible(path)));
  }

  private graphSearchRecords(): readonly { readonly label: string; readonly path: string }[] {
    const snapshot = this.indexSnapshot ?? this.graphIndexSnapshot();
    const allowed = new Set(this.structuralScopeIds);
    if (this.graphScope.mode === "local") {
      const parentId = this.topology?.nodes.get(this.graphScope.rootPath)?.parentId;
      if (parentId !== null && parentId !== undefined) allowed.add(parentId);
    }
    for (const record of this.displayGraphData?.records.values() ?? []) allowed.add(record.path);
    return [...snapshot.records.values()]
      .filter(({ path }) => allowed.has(path))
      .map(({ label: recordLabel, path }) => ({ label: recordLabel, path }));
  }

  private toolbarModel(): NodeGraphToolbarModel {
    const visibleLinks = this.displayGraphData?.model.edges.filter((edge) => edge.link).length ?? 0;
    return {
      dimension: this.dimension,
      focusPath: this.focusPath,
      linkSummary: linkCountLabel(visibleLinks),
      scopeLabel: this.scopeLabel(),
      scopeMode: this.graphScope.mode,
      searchQuery: this.searchQuery,
      searchResults: this.toolbarSearchResults(),
      showLinks: this.showLinks,
      visibleLinks,
    };
  }

  private toolbarLabels(): NodeGraphToolbarLabels {
    return {
      clearSearch: label("clearSearch"),
      dimension: label("dimension"),
      expandRange: label("expandRange"),
      expandRangeTooltip: label("expandRangeTooltip"),
      findNode: label("findNode"),
      fitGraph: label("fitGraph"),
      globalScope: t("nodeGraphReturnGlobal"),
      globalScopeTooltip: label("globalScopeTooltip"),
      localScope: t("nodeGraphViewLocal"),
      localScopeTooltip: label("localScopeTooltip"),
      nextMatch: t("nodeGraphNextMatch"),
      noLinks: label("noLinks"),
      nodeGraph: label("nodeGraph"),
      previousMatch: t("nodeGraphPreviousMatch"),
      scope: label("scope"),
      selectNodeFirst: label("selectNodeFirst"),
      showLinks: label("showLinks"),
      showLinksTooltip: label("showLinksTooltip"),
      subtreeScope: t("nodeGraphViewSubtree"),
      subtreeScopeTooltip: label("subtreeScopeTooltip"),
      viewportHelp: label("viewportHelp"),
      zoomIn: label("zoomIn"),
      zoomLevel: zoomLevelLabel(1),
      zoomOut: label("zoomOut"),
      zoomReset: label("zoomReset"),
    };
  }

  private renderToolbar(): HTMLElement {
    const toolbar = renderNodeGraphToolbar(this.contentEl, this.toolbarModel(), this.toolbarLabels(), {
      onDimension: (mode) => {
        if (this.dimension === mode) return;
        this.dimension = mode;
        if (mode === "3d") this.camera = defaultNodeGraphCamera();
        this.markWorkspaceStateDirty();
        this.render();
      },
      onExpansionMenu: (anchor) => this.openExpansionMenu(anchor),
      onLocalScope: () => {
        if (this.focusPath !== null) this.setGraphScope({ mode: "local", rootPath: this.focusPath });
      },
      onReturnGlobal: () => this.setGraphScope(GLOBAL_NODE_GRAPH_SCOPE),
      onSearchChange: (value) => this.setSearchQuery(value),
      onSearchEnter: () => {
        if (this.searchPreviewPath === null) return false;
        this.setFocus(this.searchPreviewPath);
        return true;
      },
      onSearchStep: (step) => {
        const results = this.searchSummary();
        const count = results.matches.length;
        if (count < 2) return false;
        const match = results.matches[(this.searchResultIndex(results) + step + count) % count];
        if (match === undefined) return false;
        this.previewSearchMatch(match.path);
        return true;
      },
      onShowLinks: () => {
        const viewport = this.captureViewportState();
        this.showLinks = !this.showLinks;
        this.markWorkspaceStateDirty();
        this.render();
        this.restoreViewportState(viewport);
      },
      onSubtreeScope: () => {
        if (this.focusPath !== null) this.setGraphScope({ mode: "subtree", rootPath: this.focusPath });
      },
    });
    return toolbar;
  }

  private updateSelectionControls(): void {
    for (const button of this.contentEl.querySelectorAll<HTMLButtonElement>("[data-node-graph-scope-action]")) {
      const action = button.dataset.nodeGraphScopeAction;
      const current = this.graphScope.mode === action && this.graphScope.mode !== "global"
        && this.graphScope.rootPath === this.focusPath;
      button.disabled = this.focusPath === null || current;
      const name = this.focusPath === null ? "" : this.displayGraphData?.records.get(this.focusPath)?.label ?? this.focusPath;
      const description = this.focusPath === null ? label("selectNodeFirst") : current
        ? t(action === "subtree" ? "nodeGraphAlreadySubtree" : "nodeGraphAlreadyLocal", { name })
        : t(action === "subtree" ? "nodeGraphSubtreeTarget" : "nodeGraphLocalTarget", { name });
      button.setAttribute("aria-label", description);
      button.title = description;
      describeGraphButton(button, description);
    }
    this.updateMoveMenuButton();
  }

  private updateMoveMenuButton(): void {
    const openMoveMenu = this.options.onMoveMenu;
    const controls = this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-toolbar-secondary");
    if (openMoveMenu === undefined || controls === null) return;
    let button = controls.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-move-button");
    if (button === null) {
      const anchor = controls.createEl("button", {
        cls: "folder-nodes-node-graph-move-button",
        attr: { "aria-haspopup": "menu", type: "button" },
      });
      anchor.addEventListener("click", () => {
        const record = this.moveMenuRecord();
        if (record !== undefined) openMoveMenu(anchor, record.path);
        else new Notice(t("nodeGraphSelectMovableNode"));
      });
      button = anchor;
    }
    const record = this.moveMenuRecord();
    button.disabled = record === undefined;
    button.setText(t("move"));
    const description = record === undefined ? t("nodeGraphSelectMovableNode") : t("nodeGraphMoveSelected", { name: record.label });
    button.title = description;
    describeGraphButton(button, description);
    button.setAttribute("aria-label", t("move"));
  }

  private moveMenuRecord(): GraphRecord | undefined {
    if (this.focusPath === null || this.focusPath === "") return undefined;
    const record = this.displayGraphData?.records.get(this.focusPath);
    return record?.boundary === false && record.notePath !== null ? record : undefined;
  }

  private toggleExpansion(path: string, branch: boolean): void {
    if (this.topology === null) return;
    this.selectNode(path);
    const expansion = branch
      ? toggleNodeGraphBranch(this.topology, this.currentExpansion, path)
      : toggleNodeGraphNode(this.topology, this.currentExpansion, path);
    this.setExpansion(expansion, path);
  }

  private setExpansion(expansion: NodeGraphExpansionState, anchorPath: string | null = this.focusPath): void {
    const viewport = this.captureViewportState();
    const anchor = anchorPath === null ? null : this.nodeScreenPosition(anchorPath);
    const active = this.contentEl.ownerDocument.activeElement;
    const restoreToggle = active?.matches(
      ".folder-nodes-node-graph-node-expand-handle, .folder-nodes-node-graph-focus-overlay-toggle",
    );
    this.currentExpansion = expansion;
    this.expansionSession = withNodeGraphExpansion(this.expansionSession, this.graphScope, expansion);
    this.displayGraphData = null;
    this.render();
    this.restoreViewportState(viewport);
    if (anchorPath !== null && anchor !== null) this.restoreNodePosition(anchorPath, anchor);
    if (this.dimension === "3d" && this.canvasRenderer === null) this.update3DProjection();
    if (restoreToggle && this.focusPath !== null) {
      if (this.canvasRenderer !== null) this.canvasRenderer.focusToggle();
      else this.nodeElements.get(this.focusPath)
        ?.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-node-expand-handle")?.focus({ preventScroll: true });
    }
  }

  private selectNode(path: string): void {
    const changed = this.focusPath !== path;
    this.focusPath = path;
    if (changed) this.markWorkspaceStateDirty();
    this.applyFocus(false);
    this.applyNeighborhood();
    this.updateSelectionControls();
  }

  private openNodeMenu(event: MouseEvent, path: string): void {
    this.selectNode(path);
    this.options.onNodeMenu?.(event, path, (menu) => {
      const node = this.topology?.nodes.get(path);
      if (node === undefined || !node.children.some((id) => this.structuralScopeIds.has(id))
        || this.displayGraphData?.records.get(path)?.boundary) return;
      menu.addSeparator();
      for (const expand of [true, false]) menu.addItem((item) => item
        .setTitle(t(expand ? "nodeGraphExpandBranch" : "nodeGraphCollapseBranch"))
        .setIcon(expand ? "unfold-vertical" : "fold-vertical")
        .onClick(() => {
          if (this.topology === null) return;
          this.selectNode(path);
          this.setExpansion(setNodeGraphBranch(this.topology, this.currentExpansion, path, expand), path);
        }));
      menu.addSeparator();
    });
  }

  private nodeScreenPosition(path: string): { x: number; y: number } | null {
    if (this.canvasRenderer !== null) return this.canvasRenderer.nodeScreenPosition(path);
    const rect = this.nodeElements.get(path)?.getBoundingClientRect();
    return rect === undefined ? null : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  private restoreNodePosition(path: string, anchor: { x: number; y: number }): void {
    if (this.canvasRenderer !== null) {
      this.canvasRenderer.restoreNodePosition(path, anchor);
      return;
    }
    if (this.dimension === "3d") this.update3DProjection();
    const current = this.nodeScreenPosition(path);
    if (current === null) return;
    const dx = anchor.x - current.x;
    const dy = anchor.y - current.y;
    if (this.dimension === "3d") {
      this.camera = panNodeGraphCamera(this.camera, dx, dy);
      this.update3DProjection();
      return;
    }
    const canvas = this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-stage > .folder-nodes-node-graph-canvas");
    if (canvas === null) return;
    const stage = canvas.parentElement;
    const surface = stage?.parentElement;
    if (stage !== null && surface != null && (dx !== 0 || dy !== 0)) {
      const camera = domCamera(surface, canvas);
      this.applyDom2DCamera(surface, stage, canvas,
        this.displayGraphData?.layout.width ?? pixelValue(canvas.style.width),
        this.displayGraphData?.layout.height ?? pixelValue(canvas.style.height),
        { ...camera, panX: camera.panX + dx, panY: camera.panY + dy });
    }
  }

  private openExpansionMenu(anchor: HTMLElement): void {
    if (this.topology === null) return;
    const menu = new Menu();
    for (const range of [1, 2, 3] as const) menu.addItem((item) => item
      .setTitle(rangeExpansionLabel(range))
      .setIcon("list-plus")
      .onClick(() => this.setRangeExpansion(range)));
    const total = estimateNodeGraphRangeNodeCount(this.topology, this.graphScope, "all", false);
    menu.addItem((item) => item
      .setTitle(expandAllLabel(this.graphScope, total))
      .setIcon("unfold-vertical")
      .onClick(() => this.setRangeExpansion("all")));
    menu.addSeparator();
    menu.addItem((item) => item
      .setTitle(label("collapseToFirst"))
      .setIcon("fold-vertical")
      .onClick(() => this.setRangeExpansion("collapse")));
    const rect = anchor.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom }, anchor.ownerDocument);
  }

  private setRangeExpansion(range: NodeGraphRangeDepth): void {
    if (this.topology === null) return;
    this.setExpansion(setNodeGraphRangeDepth(this.topology, this.graphScope, range));
  }

  private setSearchQuery(value: string): void {
    const previous = this.searchQuery.trim();
    const next = value.trim();
    this.searchQuery = value;
    if (previous === "" && next !== "" && this.topology !== null) {
      this.searchSnapshot = captureNodeGraphSearchSnapshot(
        this.graphScope,
        this.currentExpansion,
        this.focusPath,
        this.captureViewportState(),
      );
    }
    if (next === "") {
      const restored = this.searchSnapshot === null ? null : restoreNodeGraphSearchSnapshot(this.searchSnapshot, this.graphScope);
      this.searchSnapshot = null;
      this.searchPreviewPath = null;
      if (restored === null) {
        this.previewSearchMatch(null);
        return;
      }
      const focusChanged = this.focusPath !== restored.focusId;
      this.camera = { ...restored.camera.view3D };
      this.focusPath = restored.focusId;
      this.currentExpansion = restored.expansion;
      this.expansionSession = withNodeGraphExpansion(this.expansionSession, this.graphScope, restored.expansion);
      this.render();
      this.restoreViewportState(restored.camera);
      if (focusChanged) this.markWorkspaceStateDirty();
      return;
    }
    this.previewSearchMatch(this.searchSummary().first?.path ?? null);
  }

  private searchResultIndex(results: NodeGraphSearchSummary): number {
    return Math.max(0, results.matches.findIndex(({ path }) => path === this.searchPreviewPath));
  }

  private toolbarSearchResults(): NodeGraphToolbarSearchResults {
    if (this.searchQuery.trim() === "") return { canNavigate: false, status: "", announcement: "" };
    const results = this.searchSummary();
    const index = this.searchResultIndex(results);
    const match = results.matches[index];
    const status = match === undefined ? t("nodeGraphNoSearchResults")
      : t("nodeGraphSearchPosition", { current: index + 1, count: results.matches.length });
    return { canNavigate: results.matches.length > 1, status,
      announcement: match === undefined ? status : `${status}. ${match.path || match.label}` };
  }

  private previewSearchMatch(path: string | null): void {
    this.searchPreviewPath = path;
    if (path !== null && this.topology !== null) {
      const expanded = expandNodeGraphAncestors(this.topology, this.graphScope, this.currentExpansion, [path]);
      if (!sameIds(expanded.expandedIds, this.currentExpansion.expandedIds)) {
        this.currentExpansion = expanded;
        this.expansionSession = withNodeGraphExpansion(this.expansionSession, this.graphScope, expanded);
        this.render();
        return;
      }
    }
    const toolbar = this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-toolbar");
    if (toolbar !== null) updateNodeGraphSearchResults(toolbar, this.toolbarSearchResults());
    this.highlightSearch();
    this.centerSearchPreview();
  }

  private highlightSearch(): void {
    const { bestPaths } = this.searchSummary();
    if (this.canvasRenderer !== null) {
      this.canvasRenderer.setSearchMatches(bestPaths, this.searchPreviewPath);
      return;
    }
    for (const [path, node] of this.nodeElements) {
      node.toggleClass("is-search-match", bestPaths.has(path));
      node.toggleClass("is-search-preview", path === this.searchPreviewPath);
    }
  }

  private searchSummary(): NodeGraphSearchSummary {
    const query = this.searchQuery.trim();
    if (this.searchResultsCache?.generation === this.graphDataGeneration
      && this.searchResultsCache.query === query) return this.searchResultsCache.summary;
    const summary = summarizeNodeGraphSearch(query === "" ? [] : this.graphSearchRecords(), query);
    this.searchResultsCache = { generation: this.graphDataGeneration, query, summary };
    return summary;
  }

  private centerSearchPreview(): void {
    const path = this.searchPreviewPath;
    if (path === null) return;
    if (this.canvasRenderer !== null) {
      this.canvasRenderer.centerPath(path);
      return;
    }
    if (this.dimension === "3d") {
      const previous = this.focusPath;
      this.focusPath = path;
      this.center3DOnFocus();
      this.focusPath = previous;
      this.applyFocus(false);
      return;
    }
    this.nodeElements.get(path)?.scrollIntoView({ block: "center", inline: "center" });
  }

  private captureViewportState(): NodeGraphViewportState {
    const surface = this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
    const stage = surface?.querySelector<HTMLElement>(".folder-nodes-node-graph-stage");
    const canvas = stage?.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
    const dom2D = this.dimension === "2d" && this.canvasRenderer === null
      && surface !== null && stage != null && canvas != null
      ? {
        canvasLeft: canvas.style.left,
        canvasTop: canvas.style.top,
        canvasTransform: canvas.style.transform,
        scrollLeft: surface.scrollLeft,
        scrollTop: surface.scrollTop,
        stageHeight: stage.style.height,
        stageWidth: stage.style.width,
      }
      : null;
    return {
      canvas: this.canvasRenderer?.captureViewportState() ?? null,
      dimension: this.dimension,
      dom2D,
      view3D: { ...this.camera },
    };
  }

  private restoreViewportState(state: NodeGraphViewportState): void {
    if (state.dimension !== this.dimension) return;
    this.camera = { ...(state.canvas?.camera3D ?? state.view3D) };
    if (this.canvasRenderer !== null) {
      const current = this.canvasRenderer.captureViewportState();
      const domScaleValue = new DOMMatrix(state.dom2D?.canvasTransform || undefined).a;
      this.canvasRenderer.restoreViewportState(state.canvas ?? {
        ...current,
        camera3D: state.view3D,
        camera2D: state.dom2D === null ? current.camera2D : {
          zoom: Math.max(NODE_GRAPH_MIN_INTERACTIVE_2D_SCALE, domScaleValue),
          panX: pixelValue(state.dom2D.canvasLeft) - state.dom2D.scrollLeft,
          panY: pixelValue(state.dom2D.canvasTop) - state.dom2D.scrollTop,
        },
      });
      return;
    }
    if (state.canvas !== null && this.dimension === "2d") {
      const surface = this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
      const stage = surface?.querySelector<HTMLElement>(".folder-nodes-node-graph-stage");
      const canvas = stage?.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
      if (surface !== null && stage != null && canvas != null) {
        const width = this.displayGraphData?.layout.width ?? pixelValue(canvas.style.width);
        const height = this.displayGraphData?.layout.height ?? pixelValue(canvas.style.height);
        this.applyDom2DCamera(surface, stage, canvas, width, height, state.canvas.camera2D);
      }
      return;
    }
    if (this.dimension === "3d") {
      this.update3DProjection();
      this.updateZoomIndicator(this.camera.zoom);
      return;
    }
    if (state.dom2D === null || this.dimension !== "2d") return;
    const surface = this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-scroll");
    const stage = surface?.querySelector<HTMLElement>(".folder-nodes-node-graph-stage");
    const canvas = stage?.querySelector<HTMLElement>(".folder-nodes-node-graph-canvas");
    if (surface === null || stage == null || canvas == null) return;
    stage.style.width = state.dom2D.stageWidth;
    stage.style.height = state.dom2D.stageHeight;
    canvas.style.left = state.dom2D.canvasLeft;
    canvas.style.top = state.dom2D.canvasTop;
    canvas.style.transform = state.dom2D.canvasTransform;
    surface.scrollLeft = state.dom2D.scrollLeft;
    surface.scrollTop = state.dom2D.scrollTop;
    this.updateZoomIndicator(domScale(canvas));
  }

  private buildGraphData(): GraphData {
    this.graphDataGeneration += 1;
    this.searchResultsCache = null;
    const snapshot = this.graphIndexSnapshot();
    let topology = this.topology;
    if (topology === null || this.topologyRevision !== snapshot.revision) {
      topology = createNodeGraphTopology(
        [...snapshot.records.values()].map(({ path, parentPath }) => ({ id: path, parentId: parentPath })),
        snapshot.links,
      );
      this.topology = topology;
      this.topologyRevision = snapshot.revision;
    }
    let reconciledPersistedState = false;
    if (this.graphScope.mode !== "global" && !topology.nodes.has(this.graphScope.rootPath)) {
      this.graphScope = GLOBAL_NODE_GRAPH_SCOPE;
      reconciledPersistedState = true;
    }
    const structuralScopeIdentity = `${snapshot.revision}\u0000${nodeGraphScopeKey(this.graphScope)}`;
    if (structuralScopeIdentity !== this.structuralScopeIdentity) {
      this.structuralScopeIds = nodeGraphStructuralScopeIds(topology, this.graphScope);
      this.structuralScopeIdentity = structuralScopeIdentity;
    }
    this.currentExpansion = nodeGraphExpansionForScope(this.expansionSession, topology, this.graphScope);
    if (this.pendingFocusReveal) {
      this.pendingFocusReveal = false;
      if (this.focusPath !== null) {
        this.currentExpansion = expandNodeGraphAncestors(
          topology,
          this.graphScope,
          this.currentExpansion,
          [this.focusPath],
        );
      }
    }
    this.expansionSession = withNodeGraphExpansion(this.expansionSession, this.graphScope, this.currentExpansion);
    const scene = buildNodeGraphVisibleScene(topology, this.graphScope, this.currentExpansion, { showLinks: this.showLinks });
    while (this.focusPath !== null && !scene.nodeIds.has(this.focusPath)) {
      this.focusPath = topology.nodes.get(this.focusPath)?.parentId ?? null;
      reconciledPersistedState = true;
    }
    if (reconciledPersistedState) this.markWorkspaceStateDirty();
    const records = new Map<string, GraphRecord>();
    for (const node of scene.nodes) {
      const record = snapshot.records.get(node.id);
      if (record === undefined) continue;
      const childCount = node.linkedOnly || !this.structuralScopeIds.has(node.id)
        ? 0
        : (topology.nodes.get(node.id)?.children ?? []).filter((id) => this.structuralScopeIds.has(id)).length;
      records.set(node.id, {
        ...record,
        boundary: node.linkedOnly,
        childCount,
        expanded: childCount > 0 && this.currentExpansion.expandedIds.has(node.id),
        parentPath: node.parentId,
      });
    }
    const visibleLinks = new Map<string, Set<string>>();
    for (const { source, target } of scene.linkEdges) {
      const targets = visibleLinks.get(source) ?? new Set<string>();
      targets.add(target);
      visibleLinks.set(source, targets);
    }
    const model = buildNodeGraphModelFromNodes(
      scene.nodes.map(({ id, depth }) => ({ id, depth })),
      scene.structureEdges,
      visibleLinks,
    );
    const direction = this.settings().layoutDirection;
    const nodeWidths = nodeGraphSiblingCardWidths([...records.values()].map((record) => ({
      childCount: record.childCount ?? 0,
      id: record.path,
      label: record.label,
      parentId: record.parentPath,
    })), { direction, handleWidth: this.cardHandleWidth });
    return {
      records,
      model,
      layout: layoutNodeGraphForest(
        this.dimension === "2d" ? this.buildForest(records) : [],
        { direction, nodeWidths, nodeHeight: nodeGraphCardHeight({ direction, handleWidth: this.cardHandleWidth }) },
      ),
      points3D: this.dimension === "3d" ? layoutNodeGraph3D(model, { nodeWidths }) : [],
    };
  }

  private graphIndexSnapshot(): NodeGraphIndexSnapshot {
    const snapshot = this.options.getIndexSnapshot();
    this.indexSnapshot = snapshot;
    return snapshot;
  }

  private buildForest(records: ReadonlyMap<string, GraphRecord>): NodeGraphTree[] {
    type MutableTree = { readonly id: string; readonly children: MutableTree[] };
    const trees = new Map<string, MutableTree>();
    for (const path of records.keys()) trees.set(path, { id: path, children: [] });
    const roots: MutableTree[] = [];
    for (const record of records.values()) {
      const tree = trees.get(record.path);
      if (tree === undefined) continue;
      const parent = record.parentPath === null ? undefined : trees.get(record.parentPath);
      if (parent === undefined) roots.push(tree);
      else parent.children.push(tree);
    }
    return roots;
  }

  private settings(): NodeGraphSettings {
    return this.options.getSettings?.() ?? DEFAULT_NODE_GRAPH_SETTINGS;
  }

  private currentCardHandleWidth(): number {
    const ownerWindow = this.contentEl.ownerDocument.defaultView ?? window;
    return ownerWindow.matchMedia("(pointer: coarse)").matches
      ? NODE_GRAPH_CARD_TOUCH_HANDLE_WIDTH
      : NODE_GRAPH_CARD_HANDLE_WIDTH;
  }

  private markWorkspaceStateDirty(): void {
    const app = this.app as unknown as { readonly workspace?: { readonly requestSaveLayout?: () => void } };
    app.workspace?.requestSaveLayout?.();
  }

  private scopeLabel(): string {
    if (this.graphScope.mode === "global") return `${label("scopePrefix")}${label("globalScope")}`;
    const rootLabel = this.graphScope.rootPath === ""
      ? this.app.vault.getName()
      : this.indexSnapshot?.records.get(this.graphScope.rootPath)?.label ?? this.graphScope.rootPath;
    return t(this.graphScope.mode === "subtree" ? "nodeGraphSubtreeStatus" : "nodeGraphLocalStatus", { name: rootLabel });
  }

  private render2D(surface: HTMLElement, data: GraphData): void {
    const layout = data.layout;
    const stage = surface.createDiv({ cls: "folder-nodes-node-graph-stage" });
    stage.style.width = `${layout.width}px`;
    stage.style.height = `${layout.height}px`;
    const canvas = stage.createDiv({ cls: "folder-nodes-node-graph-canvas" });
    canvas.style.width = `${layout.width}px`;
    canvas.style.height = `${layout.height}px`;
    const svg = this.edgeLayer(canvas, layout.width, layout.height);
    const positions = new Map(layout.nodes.map((node) => [node.id, node]));
    for (const edge of edgesForShowLinks(data.model, this.showLinks)) {
      const source = positions.get(edge.source);
      const target = positions.get(edge.target);
      if (source === undefined || target === undefined) continue;
      this.render2DRelationEdge(svg, edge, source, target, layout);
    }
    for (const position of layout.nodes) {
      const record = data.records.get(position.id);
      if (record === undefined) continue;
      const node = this.createNode(canvas, record);
      node.style.left = `${position.x}px`;
      node.style.top = `${position.y}px`;
      node.style.width = `${position.width}px`;
      node.style.height = `${layout.nodeHeight}px`;
    }
    this.bindDomFocusClear(surface);
    this.bindDom2DViewport(surface, stage, canvas, layout.width, layout.height);
  }

  private render3D(surface: HTMLElement, data: GraphData): void {
    const width = Math.max(1, surface.clientWidth || this.contentEl.clientWidth || 800);
    const height = Math.max(1, surface.clientHeight || this.contentEl.clientHeight - 44 || 600);
    this.threeDViewport = { width, height };
    this.threeDSurface = surface;
    this.threeDPoints = data.points3D;
    const canvas = surface.createDiv({ cls: "folder-nodes-node-graph-canvas folder-nodes-node-graph-canvas-3d" });
    this.threeDCanvas = canvas;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    this.threeDSvg = this.edgeLayer(canvas, width, height);
    const projected = projectNodeGraph3D(this.threeDPoints, this.camera, width, height);
    this.projected3D = new Map(projected.map((point) => [point.id, point]));
    for (const edge of edgesForShowLinks(data.model, this.showLinks)) {
      const source = this.projected3D.get(edge.source);
      const target = this.projected3D.get(edge.target);
      if (source === undefined || target === undefined) continue;
      this.renderRelationEdge(this.threeDSvg, edge, source, target);
    }
    for (const point of [...projected].sort((a, b) => a.scale - b.scale || a.id.localeCompare(b.id, "en"))) {
      const record = data.records.get(point.id);
      if (record === undefined) continue;
      const node = this.createNode(canvas, record);
      node.addClass("is-3d");
      this.position3DNode(node, point);
    }
    this.bind3DInteraction(surface);
    this.bindDomFocusClear(surface);
    this.bind3DViewportControls();
  }

  private renderCanvas(surface: HTMLElement, data: GraphData): void {
    this.contentEl.addClass("is-canvas-graph");
    this.canvasRenderer = new NodeGraphCanvasRenderer(
      surface,
      {
        handleWidth: this.cardHandleWidth,
        layout: data.layout,
        model: data.model,
        points3D: data.points3D,
        records: data.records,
      },
      this.dimension,
      this.showLinks,
      this.focusPath,
      {
        hiddenLabel: (sourcePath, explicit) => explicit ? t("hiddenNode") : t("hiddenByNode", { path: sourcePath }),
        label: (key) => label(key),
        onOpen: (path, newLeaf) => void this.service.openFolderNode(path, newLeaf),
        onSelect: (path) => {
          const changed = this.focusPath !== path;
          this.focusPath = path;
          if (changed) this.markWorkspaceStateDirty();
          this.updateSelectionControls();
        },
        onToggle: (path, branch) => this.toggleExpansion(path, branch),
        onZoomChange: (zoom) => this.updateZoomIndicator(zoom),
        onContextMenu: (path, event) => this.openNodeMenu(event, path),
        overviewEdgeLimit: this.settings().overviewEdgeLimit,
        relationSummary,
        toggleLabel: (nodeLabel, childCount, expanded) => childActionLabel(
          `${expanded ? label("collapseChildren") : label("expandChildren")} ${nodeLabel}`,
          childCount,
        ),
      },
    );
    this.bindViewportControlButtons({
      currentZoom: () => this.canvasRenderer?.currentZoom() ?? 1,
      fit: () => this.canvasRenderer?.fit(),
      reset: () => this.canvasRenderer?.resetZoom(),
      zoomBy: (factor) => this.canvasRenderer?.zoomBy(factor),
    });
  }

  private edgeLayer(canvas: HTMLElement, width: number, height: number): SVGSVGElement {
    return canvas.createSvg("svg", {
      cls: "folder-nodes-node-graph-edges",
      attr: { width: String(width), height: String(height), viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" },
    });
  }

  private renderRelationEdge(
    svg: SVGSVGElement,
    edge: NodeGraphModelEdge,
    source: NodeGraphProjectedPoint,
    target: NodeGraphProjectedPoint,
  ): void {
    const sourceBox = this.projectedNodeBox(source);
    const targetBox = this.projectedNodeBox(target);
    if (edge.structure) {
      this.path(
        svg,
        edge.source,
        edge.target,
        nodeGraphCubicPath(nodeGraphStructureGeometry(sourceBox, targetBox, this.settings().layoutDirection)),
        "is-structure",
        0,
      );
    }
    if (this.showLinks && edge.link) {
      const offset = edge.structure ? 4 : 0;
      const geometry = nodeGraphLinkGeometry(sourceBox, targetBox, offset);
      this.path(
        svg,
        edge.source,
        edge.target,
        nodeGraphQuadraticPath(geometry),
        "is-link",
        offset,
      );
    }
  }

  private render2DRelationEdge(
    svg: SVGSVGElement,
    edge: NodeGraphModelEdge,
    source: NodeGraphLayout["nodes"][number],
    target: NodeGraphLayout["nodes"][number],
    layout: NodeGraphLayout,
  ): void {
    const sourceBox = nodeGraphBoxFromTopLeft(source.x, source.y, source.width, layout.nodeHeight);
    const targetBox = nodeGraphBoxFromTopLeft(target.x, target.y, target.width, layout.nodeHeight);
    if (edge.structure) {
      this.path(
        svg,
        edge.source,
        edge.target,
        nodeGraphCubicPath(nodeGraphStructureGeometry(sourceBox, targetBox, layout.direction)),
        "is-structure",
        0,
      );
    }
    if (this.showLinks && edge.link) {
      const offset = edge.structure ? 7 : 0;
      this.path(
        svg,
        edge.source,
        edge.target,
        nodeGraphQuadraticPath(nodeGraphLinkGeometry(sourceBox, targetBox, offset)),
        "is-link",
        offset,
      );
    }
  }

  private path(
    svg: SVGSVGElement,
    source: string,
    target: string,
    pathData: string,
    kind: "is-link" | "is-structure",
    offset: number,
  ): void {
    svg.createSvg("path", {
      cls: kind,
      attr: {
        d: pathData,
        "data-edge-source": source,
        "data-edge-target": target,
        "data-edge-offset": String(offset),
      },
    });
  }

  private createNode(canvas: HTMLElement, record: GraphRecord): HTMLElement {
    const title = record.path === "" ? this.app.vault.getName() : record.path;
    const accessibleTitle = record.boundary ? `${title}\n${label("boundaryNode")}` : title;
    const hiddenTitle = record.hiddenSourcePath === null || record.hiddenSourcePath === undefined
      ? accessibleTitle
      : `${accessibleTitle}\n${record.hiddenExplicit ? t("hiddenNode") : t("hiddenByNode", { path: record.hiddenSourcePath })}`;
    const topologyNode = this.topology?.nodes.get(record.path);
    const childIds = (topologyNode?.children ?? []).filter((id) => this.structuralScopeIds.has(id));
    const expandable = !record.boundary && this.structuralScopeIds.has(record.path) && childIds.length > 0;
    const expanded = expandable && this.currentExpansion.expandedIds.has(record.path);
    const node = canvas.createDiv({
      cls: [
        "folder-nodes-node-graph-node",
        record.boundary ? "is-boundary" : "",
        expandable ? expanded ? "is-expanded" : "is-collapsed" : "is-leaf",
      ].filter(Boolean).join(" "),
      attr: { "data-node-path": record.path, title: hiddenTitle },
    });
    node.style.setProperty("--folder-nodes-node-graph-expansion-width", `${nodeGraphExpansionHandleWidth(childIds.length, this.cardHandleWidth)}px`);
    const icon = node.createEl("button", {
      cls: "folder-nodes-node-graph-node-icon-handle",
      attr: { type: "button", "aria-label": hiddenTitle },
    });
    const visual = record.visual;
    if (visual.kind === "fallback") setIcon(icon, record.path === "" ? "home" : "folder");
    else renderVisual(icon, visual, record.label);
    icon.setAttribute("aria-label", hiddenTitle);
    icon.addEventListener("click", () => this.selectNode(record.path));
    const body = node.createEl("button", {
      cls: "folder-nodes-node-graph-node-body",
      attr: { "aria-label": hiddenTitle, type: "button" },
    });
    body.createSpan({ cls: "folder-nodes-node-graph-label", text: record.label });
    this.bindNodePlacement(node, body, record);
    if (record.hiddenExplicit) {
      body.createSpan({ cls: "folder-nodes-hidden-status folder-nodes-status-badge is-hidden", text: t("hiddenNode"), attr: { "aria-hidden": "true" } });
    } else if (record.hiddenSourcePath !== null && record.hiddenSourcePath !== undefined) node.addClass("folder-nodes-hidden-inherited");
    setTooltip(body, hiddenTitle);
    body.addEventListener("click", () => {
      this.selectNode(record.path);
    });
    body.addEventListener("dblclick", (event) => {
      void this.service.openFolderNode(record.path, event.ctrlKey || event.metaKey);
    });
    body.addEventListener("keydown", (event) => {
      if (!this.keyScopeActive || !this.contentEl.contains(body) || event.defaultPrevented || event.key !== "Enter") return;
      const chord = graphActivationChord(event);
      if (chord !== "plain" && chord !== "mod") return;
      event.preventDefault();
      if (event.repeat || event.isComposing) return;
      void this.service.openFolderNode(record.path, chord === "mod");
    });
    if (expandable) {
      const action = expanded ? label("collapseChildren") : label("expandChildren");
      const expand = node.createEl("button", {
        cls: "folder-nodes-node-graph-node-expand-handle",
        attr: {
          "aria-expanded": String(expanded),
          "aria-label": childActionLabel(action, childIds.length),
          type: "button",
        },
      });
      expand.createSpan({ cls: "folder-nodes-node-graph-node-child-count", text: String(childIds.length) });
      setIcon(expand.createSpan({ cls: "folder-nodes-node-graph-node-expand-icon" }), expanded ? "minus" : "plus");
      setTooltip(expand, `${childActionLabel(action, childIds.length)} · ${label("altBranchHint")}`);
      expand.addEventListener("click", (event) => {
        if (!this.keyScopeActive || !this.contentEl.contains(expand) || !graphHandleClickAllowed(event)) return;
        event.stopPropagation();
        this.toggleExpansion(record.path, event.altKey);
      });
      expand.addEventListener("keydown", (event) => {
        if (!this.keyScopeActive || !this.contentEl.contains(expand) || event.defaultPrevented || graphActivationChord(event) !== "branch") return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat || event.isComposing) return;
        this.toggleExpansion(record.path, true);
      });
    }
    node.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.openNodeMenu(event, record.path);
    });
    this.nodeElements.set(record.path, node);
    return node;
  }

  private bind3DInteraction(surface: HTMLElement): void {
    surface.addEventListener("pointerdown", (event) => {
      const target = event.target as Element | null;
      const startsOnNode = target?.closest(".folder-nodes-node-graph-node") !== null;
      if (startsOnNode && !(event.pointerType === "touch" && this.pointers.size > 0)) return;
      const pan = event.shiftKey || event.button === 1;
      this.pointers.set(event.pointerId, {
        pan,
        pointerType: event.pointerType,
        x: event.clientX,
        y: event.clientY,
      });
      this.drag = { pointerId: event.pointerId, pan: event.shiftKey || event.button === 1, x: event.clientX, y: event.clientY };
      if (event.pointerType === "touch" && this.pointers.size > 1) this.drag = null;
      surface.setPointerCapture?.(event.pointerId);
      surface.addClass("is-dragging");
    });
    surface.addEventListener("pointermove", (event) => {
      const pointer = this.pointers.get(event.pointerId);
      if (pointer?.pointerType === "touch" && this.pointers.size > 1) {
        const before = touchGesture(this.pointers.values());
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        const after = touchGesture(this.pointers.values());
        if (before !== null && after !== null) {
          this.camera = panNodeGraphCamera(this.camera, after.centerX - before.centerX, after.centerY - before.centerY);
          if (before.distance > 0 && after.distance > 0 && this.threeDViewport !== null) {
            const factor = after.distance / before.distance;
            const bounds = surface.getBoundingClientRect();
            this.camera = zoomNodeGraphCameraAt(
              this.camera,
              -Math.log(factor) / 0.0015,
              after.centerX - bounds.left,
              after.centerY - bounds.top,
              this.threeDViewport.width,
              this.threeDViewport.height,
            );
            this.updateZoomIndicator(this.camera.zoom);
          }
          this.update3DProjection();
        }
        return;
      }
      if (this.drag === null || event.pointerId !== this.drag.pointerId) return;
      const deltaX = event.clientX - this.drag.x;
      const deltaY = event.clientY - this.drag.y;
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
      if (pointer !== undefined) {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
      }
      this.camera = this.drag.pan
        ? panNodeGraphCamera(this.camera, deltaX, deltaY)
        : rotateNodeGraphCamera(this.camera, deltaX, deltaY);
      this.update3DProjection();
    });
    const finish = (event: PointerEvent): void => {
      if (!this.pointers.delete(event.pointerId)) return;
      if (this.pointers.size === 0) {
        this.drag = null;
        surface.removeClass("is-dragging");
        return;
      }
      const remaining = this.pointers.entries().next().value;
      this.drag = remaining === undefined ? null : {
        pointerId: remaining[0],
        pan: remaining[1].pan,
        x: remaining[1].x,
        y: remaining[1].y,
      };
    };
    surface.addEventListener("pointerup", finish);
    surface.addEventListener("pointercancel", finish);
    surface.addEventListener("wheel", (event) => {
      event.preventDefault();
      if (this.threeDViewport === null) return;
      const bounds = surface.getBoundingClientRect();
      this.camera = zoomNodeGraphCameraAt(
        this.camera,
        event.deltaY,
        event.clientX - bounds.left,
        event.clientY - bounds.top,
        this.threeDViewport.width,
        this.threeDViewport.height,
      );
      this.updateZoomIndicator(this.camera.zoom);
      this.update3DProjection();
    }, { passive: false });
  }

  private bindDomFocusClear(surface: HTMLElement): void {
    let press: { moved: boolean; pointerId: number; pointerType: string; x: number; y: number } | null = null;
    surface.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "touch" && event.button !== 0) return;
      const target = event.target as Element | null;
      if (target?.closest(".folder-nodes-node-graph-node") !== null) return;
      if (press !== null) {
        press.moved = true;
        return;
      }
      press = {
        moved: false,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.clientX,
        y: event.clientY,
      };
    });
    surface.addEventListener("pointermove", (event) => {
      if (press === null || press.pointerId !== event.pointerId) return;
      const slop = press.pointerType === "touch" ? NODE_GRAPH_TOUCH_PRESS_SLOP : NODE_GRAPH_MOUSE_PRESS_SLOP;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > slop) press.moved = true;
    });
    const finish = (event: PointerEvent, clear: boolean): void => {
      if (press === null || press.pointerId !== event.pointerId) return;
      const shouldClear = clear && !press.moved;
      press = null;
      if (shouldClear) this.setFocus(null);
    };
    surface.addEventListener("pointerup", (event) => finish(event, true));
    surface.addEventListener("pointercancel", (event) => finish(event, false));
    surface.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || this.focusPath === null) return;
      event.preventDefault();
      event.stopPropagation();
      this.setFocus(null);
    });
  }

  private update3DProjection(): void {
    if (this.threeDViewport === null || this.threeDSvg === null) return;
    const projected = projectNodeGraph3D(this.threeDPoints, this.camera, this.threeDViewport.width, this.threeDViewport.height);
    this.projected3D = new Map(projected.map((point) => [point.id, point]));
    for (const point of projected) {
      const node = this.nodeElements.get(point.id);
      if (node !== undefined) this.position3DNode(node, point);
    }
    for (const edgeElement of this.threeDSvg.querySelectorAll<SVGPathElement>("path[data-edge-source][data-edge-target]")) {
      const sourceId = edgeElement.dataset.edgeSource;
      const targetId = edgeElement.dataset.edgeTarget;
      if (sourceId === undefined || targetId === undefined) continue;
      const source = this.projected3D.get(sourceId);
      const target = this.projected3D.get(targetId);
      if (source === undefined || target === undefined) continue;
      const offset = Number(edgeElement.dataset.edgeOffset ?? 0);
      const boundedOffset = Number.isFinite(offset) ? offset : 0;
      edgeElement.setAttribute("d", edgeElement.classList.contains("is-link")
        ? nodeGraphQuadraticPath(nodeGraphLinkGeometry(this.projectedNodeBox(source), this.projectedNodeBox(target), boundedOffset))
        : nodeGraphCubicPath(nodeGraphStructureGeometry(
          this.projectedNodeBox(source),
          this.projectedNodeBox(target),
          this.settings().layoutDirection,
        )));
    }
    this.applyFocus(false);
  }

  private resize3DViewport(): void {
    if (this.dimension !== "3d" || this.threeDSurface === null || this.threeDCanvas === null || this.threeDSvg === null) return;
    const width = Math.max(1, this.threeDSurface.clientWidth || this.contentEl.clientWidth || 800);
    const height = Math.max(1, this.threeDSurface.clientHeight || this.contentEl.clientHeight - 76 || 600);
    if (this.threeDViewport?.width === width && this.threeDViewport.height === height) return;
    this.threeDViewport = { width, height };
    this.threeDCanvas.style.width = `${width}px`;
    this.threeDCanvas.style.height = `${height}px`;
    this.threeDSvg.setAttribute("width", String(width));
    this.threeDSvg.setAttribute("height", String(height));
    this.threeDSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    this.update3DProjection();
  }

  private position3DNode(node: HTMLElement, point: NodeGraphProjectedPoint): void {
    const scale = this.projectedNodeScale(point);
    node.style.setProperty("--folder-nodes-node-graph-card-width", `${point.width ?? NODE_GRAPH_CARD_WIDTH_REGULAR}px`);
    node.style.left = `${point.x}px`;
    node.style.top = `${point.y}px`;
    node.style.zIndex = String(Math.max(1, Math.round(point.scale * 1000)));
    node.style.transform = `translate(-50%, -50%) scale(${scale})`;
    node.removeClass("is-depth-near", "is-depth-mid", "is-depth-far");
    node.addClass(scale >= 1.02 ? "is-depth-near" : scale >= 0.82 ? "is-depth-mid" : "is-depth-far");
  }

  private projectedNodeBox(point: NodeGraphProjectedPoint): ReturnType<typeof nodeGraphBoxFromCenter> {
    const scale = this.projectedNodeScale(point);
    if (this.denseThreeD && point.id !== this.focusPath) return nodeGraphBoxFromCenter(point.x, point.y, 8 * scale, 8 * scale);
    return nodeGraphBoxFromCenter(
      point.x,
      point.y,
      (point.width ?? NODE_GRAPH_CARD_WIDTH_REGULAR) / 2 * scale,
      (this.displayGraphData?.layout.nodeHeight ?? nodeGraphCardHeight()) / 2 * scale,
    );
  }

  private projectedNodeScale(point: NodeGraphProjectedPoint): number {
    return Math.max(NODE_GRAPH_DOM_MIN_SCALE, Math.min(1.2, point.scale));
  }

  private applyFocus(scrollIntoView: boolean): void {
    for (const [path, element] of this.nodeElements) {
      const selected = path === this.focusPath;
      if (selected === element.classList.contains("is-focused")) continue;
      element.toggleClass("is-focused", selected);
      const body = element.querySelector(".folder-nodes-node-graph-node-body");
      if (selected) body?.setAttribute("aria-current", "true");
      else body?.removeAttribute("aria-current");
    }
    if (!scrollIntoView || this.focusPath === null) return;
    this.nodeElements.get(this.focusPath)?.scrollIntoView({ block: "center", inline: "center" });
  }

  private applyNeighborhood(): void {
    if (this.canvasRenderer !== null) {
      this.canvasRenderer.setFocus(this.focusPath, false);
      return;
    }
    const selected = this.focusPath;
    const model = this.displayGraphData?.model ?? { nodes: [], edges: [] };
    const context = nodeGraphFocusContextIds(model, selected, this.showLinks);
    const neighbors = new Set<string>();
    for (const edge of edgesForShowLinks(model, this.showLinks)) {
      if (edge.source === selected) neighbors.add(edge.target);
      else if (edge.target === selected) neighbors.add(edge.source);
    }
    for (const [path, node] of this.nodeElements) {
      node.toggleClass("is-neighbor", neighbors.has(path));
      node.toggleClass("is-muted", selected !== null && !context.has(path));
    }
    for (const edge of this.contentEl.querySelectorAll<SVGElement>(".folder-nodes-node-graph-edges [data-edge-source][data-edge-target]")) {
      const connected = selected !== null
        && (edge.dataset.edgeSource === selected || edge.dataset.edgeTarget === selected);
      const contextual = selected !== null
        && context.has(edge.dataset.edgeSource ?? "")
        && context.has(edge.dataset.edgeTarget ?? "");
      edge.classList.toggle("is-connected", connected);
      edge.classList.toggle("is-muted", selected !== null && !contextual);
    }
  }

  private center3DOnFocus(): void {
    if (this.focusPath === null || this.threeDViewport === null) {
      this.applyFocus(false);
      return;
    }
    const point = this.projected3D.get(this.focusPath);
    if (point === undefined) {
      this.applyFocus(false);
      return;
    }
    this.camera = panNodeGraphCamera(
      this.camera,
      this.threeDViewport.width / 2 - point.x,
      this.threeDViewport.height / 2 - point.y,
    );
    this.update3DProjection();
  }

  private bindViewportControlButtons(controls: {
    readonly currentZoom: () => number;
    readonly fit: () => void;
    readonly reset: () => void;
    readonly zoomBy: (factor: number) => void;
  }): void {
    this.disconnectViewportButtons?.();
    const zoomOut = this.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-out']");
    const zoomReset = this.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-reset']");
    const zoomIn = this.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-in']");
    const fit = this.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='fit']");
    const bindings = ([
      [zoomOut, () => controls.zoomBy(1 / NODE_GRAPH_ZOOM_STEP)],
      [zoomReset, () => controls.reset()],
      [zoomIn, () => controls.zoomBy(NODE_GRAPH_ZOOM_STEP)],
      [fit, () => controls.fit()],
    ] as const).map(([button, action]) => [button, () => {
      const before = controls.currentZoom();
      action();
      this.announceZoomChange(before, controls.currentZoom());
    }] as const);
    for (const [button, handler] of bindings) button?.addEventListener("click", handler);
    this.disconnectViewportButtons = () => {
      for (const [button, handler] of bindings) button?.removeEventListener("click", handler);
    };
    this.updateZoomIndicator(controls.currentZoom());
  }

  private bindViewportKeyboard(surface: HTMLElement, controls: {
    readonly currentZoom: () => number;
    readonly fit: () => void;
    readonly zoomBy: (factor: number) => void;
  }): void {
    surface.addEventListener("keydown", (event) => {
      if (event.repeat) return;
      if (!["+", "=", "-", "0"].includes(event.key)) return;
      event.preventDefault();
      const before = controls.currentZoom();
      if (event.key === "0") controls.fit();
      else controls.zoomBy(event.key === "-" ? 1 / NODE_GRAPH_ZOOM_STEP : NODE_GRAPH_ZOOM_STEP);
      this.announceZoomChange(before, controls.currentZoom());
    });
  }

  private updateZoomIndicator(zoom: number): void {
    this.contentEl.style.setProperty("--folder-nodes-node-graph-outline-scale", String(this.dimension === "2d" ? zoom : 1));
    const button = this.contentEl.querySelector<HTMLButtonElement>("[data-node-graph-action='zoom-reset']");
    if (button === null) return;
    const percent = Math.max(1, Math.round(zoom * 100));
    button.setText(`${percent}%`);
    button.setAttribute("aria-label", zoomLevelLabel(zoom));
  }

  private announceZoomChange(before: number, after: number): void {
    if (Math.round(before * 100) === Math.round(after * 100)) return;
    this.contentEl.querySelector<HTMLElement>(".folder-nodes-node-graph-zoom-announcement")?.setText(zoomLevelLabel(after));
  }

  private bindDom2DViewport(
    surface: HTMLElement,
    stage: HTMLElement,
    canvas: HTMLElement,
    width: number,
    height: number,
  ): void {
    const zoomBy = (factor: number, anchorX = surface.clientWidth / 2, anchorY = surface.clientHeight / 2): void => {
      this.zoomDom2D(surface, stage, canvas, width, height, factor, anchorX, anchorY);
    };
    surface.addEventListener("wheel", (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const bounds = surface.getBoundingClientRect();
      zoomBy(
        Math.exp(-event.deltaY * 0.0015),
        event.clientX - bounds.left,
        event.clientY - bounds.top,
      );
    }, { passive: false });
    let pan: { pointerId: number; camera: NodeGraphCanvasCamera; x: number; y: number } | null = null;
    surface.addClass("is-mouse-pannable");
    surface.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch" || (event.button !== 0 && event.button !== 1)) return;
      const target = event.target as Element | null;
      if (target?.closest(".folder-nodes-node-graph-node") !== null) return;
      event.preventDefault();
      pan = {
        pointerId: event.pointerId,
        camera: domCamera(surface, canvas),
        x: event.clientX,
        y: event.clientY,
      };
      surface.setPointerCapture?.(event.pointerId);
      surface.addClass("is-dragging");
    });
    surface.addEventListener("pointermove", (event) => {
      if (pan === null || event.pointerId !== pan.pointerId) return;
      this.applyDom2DCamera(surface, stage, canvas, width, height, {
        ...pan.camera,
        panX: pan.camera.panX + event.clientX - pan.x,
        panY: pan.camera.panY + event.clientY - pan.y,
      });
    });
    const finishPan = (event: PointerEvent): void => {
      if (pan === null || event.pointerId !== pan.pointerId) return;
      pan = null;
      surface.removeClass("is-dragging");
    };
    surface.addEventListener("pointerup", finishPan);
    surface.addEventListener("pointercancel", finishPan);
    surface.addEventListener("lostpointercapture", finishPan);
    const controls = {
      currentZoom: () => domScale(canvas),
      fit: () => {
        this.fit2D(surface, stage, canvas, width, height);
        this.updateZoomIndicator(domScale(canvas));
      },
      reset: () => zoomBy(1 / domScale(canvas)),
      zoomBy,
    };
    this.bindViewportControlButtons(controls);
    this.bindViewportKeyboard(surface, controls);
  }

  private zoomDom2D(
    surface: HTMLElement,
    stage: HTMLElement,
    canvas: HTMLElement,
    width: number,
    height: number,
    factor: number,
    anchorX: number,
    anchorY: number,
  ): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const camera = zoomNodeGraphCanvasCamera(domCamera(surface, canvas), -Math.log(factor) / 0.0015,
      anchorX, anchorY, NODE_GRAPH_MIN_INTERACTIVE_2D_SCALE);
    this.applyDom2DCamera(surface, stage, canvas, width, height, camera);
  }

  private applyDom2DCamera(
    surface: HTMLElement, stage: HTMLElement, canvas: HTMLElement,
    width: number, height: number, camera: NodeGraphCanvasCamera,
  ): void {
    const viewport = nodeGraphDomViewport(camera, { width, height }, { width: surface.clientWidth, height: surface.clientHeight });
    stage.style.width = `${viewport.width}px`;
    stage.style.height = `${viewport.height}px`;
    canvas.style.left = `${viewport.left}px`;
    canvas.style.top = `${viewport.top}px`;
    canvas.style.transform = `scale(${camera.zoom})`;
    surface.scrollLeft = viewport.scrollLeft;
    surface.scrollTop = viewport.scrollTop;
    this.updateZoomIndicator(camera.zoom);
  }

  private bind3DViewportControls(): void {
    const zoomBy = (factor: number): void => {
      if (this.threeDViewport === null || !Number.isFinite(factor) || factor <= 0) return;
      this.camera = zoomNodeGraphCameraAt(
        this.camera,
        -Math.log(factor) / 0.0015,
        this.threeDViewport.width / 2,
        this.threeDViewport.height / 2,
        this.threeDViewport.width,
        this.threeDViewport.height,
      );
      this.updateZoomIndicator(this.camera.zoom);
      this.update3DProjection();
    };
    const fit = (): void => {
      if (this.threeDViewport === null) return;
      this.camera = fitNodeGraphCamera(
        this.threeDPoints,
        this.camera,
        this.threeDViewport.width,
        this.threeDViewport.height,
        48,
        this.denseThreeD ? NODE_GRAPH_DENSE_3D_FIT_SCALE : NODE_GRAPH_DOM_MIN_SCALE,
        this.displayGraphData?.layout.nodeHeight,
      );
      this.updateZoomIndicator(this.camera.zoom);
      this.update3DProjection();
    };
    const controls = {
      currentZoom: () => this.camera.zoom,
      fit,
      reset: () => zoomBy(1 / this.camera.zoom),
      zoomBy,
    };
    this.bindViewportControlButtons(controls);
    if (this.threeDSurface !== null) this.bindViewportKeyboard(this.threeDSurface, controls);
  }

  private fit2D(surface: HTMLElement, stage: HTMLElement, canvas: HTMLElement, width: number, height: number): void {
    const fit = fitNodeGraphViewport(
      width,
      height,
      surface.clientWidth,
      surface.clientHeight,
      24,
      NODE_GRAPH_DOM_MIN_2D_SCALE,
    );
    stage.style.width = `${fit.stageWidth}px`;
    stage.style.height = `${fit.stageHeight}px`;
    canvas.style.left = `${fit.offsetX}px`;
    canvas.style.top = `${fit.offsetY}px`;
    canvas.style.transform = `scale(${fit.scale})`;
    let left = 0;
    let top = 0;
    if (fit.stageWidth > surface.clientWidth || fit.stageHeight > surface.clientHeight) {
      const fallbackPath = this.displayGraphData?.model.nodes[0]?.id;
      const target = this.focusPath === null ? fallbackPath === undefined ? null : this.nodeElements.get(fallbackPath) : this.nodeElements.get(this.focusPath);
      if (target !== null && target !== undefined) {
        const centerX = (Number.parseFloat(target.style.left) + Number.parseFloat(target.style.width) / 2) * fit.scale + fit.offsetX;
        const centerY = (Number.parseFloat(target.style.top) + Number.parseFloat(target.style.height) / 2) * fit.scale + fit.offsetY;
        left = Math.max(0, centerX - surface.clientWidth / 2);
        top = Math.max(0, centerY - surface.clientHeight / 2);
      }
    }
    surface.scrollTo({ left, top, behavior: "smooth" });
  }
}

function touchGesture(pointers: Iterable<GraphPointer>): {
  readonly centerX: number;
  readonly centerY: number;
  readonly distance: number;
} | null {
  const [first, second] = [...pointers].filter(({ pointerType }) => pointerType === "touch");
  if (first === undefined || second === undefined) return null;
  return {
    centerX: (first.x + second.x) / 2,
    centerY: (first.y + second.y) / 2,
    distance: Math.hypot(second.x - first.x, second.y - first.y),
  };
}

function relationSummary(structure: number, links: number): string {
  return t("nodeGraphRelationSummary", { structure, links });
}

function domScale(canvas: HTMLElement): number {
  const scale = new DOMMatrix(canvas.style.transform || undefined).a;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

function pixelValue(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function domCamera(surface: HTMLElement, canvas: HTMLElement): NodeGraphCanvasCamera {
  return {
    zoom: domScale(canvas),
    panX: pixelValue(canvas.style.left) - surface.scrollLeft,
    panY: pixelValue(canvas.style.top) - surface.scrollTop,
  };
}

function zoomLevelLabel(zoom: number): string {
  return t("nodeGraphZoomLevel", { percent: Math.max(1, Math.round(zoom * 100)) });
}

function label(
  key: "altBranchHint" | "boundaryNode" | "clearSearch" | "collapseChildren" | "collapseToFirst" | "dimension" | "disabledGraph" | "expandChildren" | "expandRange" | "expandRangeTooltip" | "findNode" | "fitGraph" | "globalScope" | "globalScopeTooltip" | "largeGraph" | "localScope" | "localScopeTooltip" | "nodeGraph" | "noLinks" | "scope" | "scopePrefix" | "selectNodeFirst" | "showLinks" | "showLinksTooltip" | "subtreeScope" | "subtreeScopeTooltip" | "viewportHelp" | "zoomIn" | "zoomOut" | "zoomReset",
): string {
  const translationKey = ({
    altBranchHint: "nodeGraphToggleBranch",
    boundaryNode: "nodeGraphBoundaryNode",
    clearSearch: "nodeGraphClearSearch",
    collapseChildren: "nodeGraphCollapseChildren",
    collapseToFirst: "nodeGraphCollapseToLevelOne",
    dimension: "nodeGraphDimension",
    disabledGraph: "nodeGraphDisabledDesc",
    expandChildren: "nodeGraphExpandChildren",
    expandRange: "nodeGraphExpandRange",
    expandRangeTooltip: "nodeGraphExpandRangeTooltip",
    findNode: "nodeGraphFindNode",
    fitGraph: "nodeGraphFitGraph",
    globalScope: "nodeGraphGlobalScope",
    globalScopeTooltip: "nodeGraphGlobalScopeTooltip",
    largeGraph: "nodeGraphLargeGraphAria",
    localScope: "nodeGraphLocalScope",
    localScopeTooltip: "nodeGraphLocalScopeTooltip",
    nodeGraph: "nodeGraph",
    noLinks: "nodeGraphNoLinks",
    scope: "nodeGraphScope",
    scopePrefix: "nodeGraphScopePrefix",
    selectNodeFirst: "nodeGraphSelectNodeFirst",
    showLinks: "nodeGraphShowLinks",
    showLinksTooltip: "nodeGraphShowLinksTooltip",
    subtreeScope: "nodeGraphSubtreeScope",
    subtreeScopeTooltip: "nodeGraphSubtreeScopeTooltip",
    viewportHelp: "nodeGraphViewportHelp",
    zoomIn: "nodeGraphZoomIn",
    zoomOut: "nodeGraphZoomOut",
    zoomReset: "nodeGraphResetZoom",
  } as const)[key];
  return t(translationKey);
}

function rangeExpansionLabel(range: 1 | 2 | 3): string {
  if (range === 1) return t("nodeGraphExpandOneLevel");
  return t(range === 2 ? "nodeGraphExpandTwoLevels" : "nodeGraphExpandThreeLevels");
}

function expandAllLabel(scope: NodeGraphScope, count: number): string {
  const key = scope.mode === "global"
    ? "nodeGraphExpandAllGlobal"
    : scope.mode === "subtree" ? "nodeGraphExpandAllSubtree" : "nodeGraphExpandAllLocal";
  return t(key, { count: count.toLocaleString() });
}

function childActionLabel(action: string, count: number): string {
  return t("nodeGraphActionCount", { action, count });
}

function linkCountLabel(count: number): string {
  return t("nodeGraphVisibleLinks", { count });
}

function sameIds(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  return left.size === right.size && [...left].every((id) => right.has(id));
}

function remapNodeGraphPath(path: string, previous: string, next: string): string {
  const normalized = normalizeVaultPath(path);
  if (!isWithin(normalized, previous)) return normalized;
  return normalized === previous ? next : normalizeVaultPath(`${next}${normalized.slice(previous.length)}`);
}

function remapNodeGraphExpansion(
  expansion: NodeGraphExpansionState,
  remap: (path: string) => string,
): NodeGraphExpansionState {
  return graphExpansionState(
    [...expansion.expandedIds].map(remap),
    [...expansion.collapsedIds ?? []].map(remap),
  );
}

function filterNodeGraphExpansion(
  expansion: NodeGraphExpansionState,
  retained: (path: string) => boolean,
): NodeGraphExpansionState {
  return graphExpansionState(
    [...expansion.expandedIds].filter(retained),
    [...expansion.collapsedIds ?? []].filter(retained),
  );
}

function remapNodeGraphExpansionSession(
  session: NodeGraphExpansionSession,
  remap: (path: string) => string,
): NodeGraphExpansionSession {
  const scopes = new Map<string, NodeGraphExpansionState>();
  for (const [scopeKey, expansion] of session.scopes) {
    const key = remapNodeGraphScopeKey(scopeKey, remap);
    const remapped = remapNodeGraphExpansion(expansion, remap);
    const existing = scopes.get(key);
    scopes.set(key, existing === undefined
      ? remapped
      : graphExpansionState(
        [...existing.expandedIds, ...remapped.expandedIds],
        [...existing.collapsedIds ?? [], ...remapped.collapsedIds ?? []],
      ));
  }
  return { scopes };
}

function filterNodeGraphExpansionSession(
  session: NodeGraphExpansionSession,
  retained: (path: string) => boolean,
): NodeGraphExpansionSession {
  const scopes = new Map<string, NodeGraphExpansionState>();
  for (const [scopeKey, expansion] of session.scopes) {
    const root = nodeGraphScopeKeyRoot(scopeKey);
    if (root !== null && !retained(root)) continue;
    scopes.set(scopeKey, filterNodeGraphExpansion(expansion, retained));
  }
  return { scopes };
}

function graphExpansionState(expanded: Iterable<string>, collapsed: Iterable<string>): NodeGraphExpansionState {
  const collapsedIds = new Set(collapsed);
  const expandedIds = new Set([...expanded].filter((id) => !collapsedIds.has(id)));
  return collapsedIds.size === 0 ? { expandedIds } : { collapsedIds, expandedIds };
}

function remapNodeGraphScopeKey(scopeKey: string, remap: (path: string) => string): string {
  const separator = scopeKey.indexOf(":");
  if (separator < 0) return scopeKey;
  return `${scopeKey.slice(0, separator)}:${remap(scopeKey.slice(separator + 1))}`;
}

function nodeGraphScopeKeyRoot(scopeKey: string): string | null {
  const separator = scopeKey.indexOf(":");
  return separator < 0 ? null : normalizeVaultPath(scopeKey.slice(separator + 1));
}
