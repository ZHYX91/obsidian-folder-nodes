import { SearchComponent, setIcon, setTooltip } from "obsidian";

import type { NodeGraphDimension } from "../core/types";

export interface NodeGraphToolbarLabels {
  readonly clearSearch: string;
  readonly dimension: string;
  readonly expandRange: string;
  readonly expandRangeTooltip: string;
  readonly findNode: string;
  readonly fitGraph: string;
  readonly globalScope: string;
  readonly globalScopeTooltip: string;
  readonly localScope: string;
  readonly localScopeTooltip: string;
  readonly nextMatch: string;
  readonly noLinks: string;
  readonly nodeGraph: string;
  readonly previousMatch: string;
  readonly scope: string;
  readonly selectNodeFirst: string;
  readonly showLinks: string;
  readonly showLinksTooltip: string;
  readonly subtreeScope: string;
  readonly subtreeScopeTooltip: string;
  readonly viewportHelp: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly zoomReset: string;
  readonly zoomLevel: string;
}

export interface NodeGraphToolbarModel {
  readonly dimension: NodeGraphDimension;
  readonly focusPath: string | null;
  readonly linkSummary: string;
  readonly scopeLabel: string;
  readonly scopeMode: "global" | "local" | "subtree";
  readonly searchQuery: string;
  readonly searchResults: NodeGraphToolbarSearchResults;
  readonly showLinks: boolean;
  readonly visibleLinks: number;
}

export interface NodeGraphToolbarSearchResults {
  readonly canNavigate: boolean;
  readonly status: string;
  readonly announcement: string;
}

export interface NodeGraphToolbarActions {
  readonly onDimension: (dimension: NodeGraphDimension) => void;
  readonly onExpansionMenu: (anchor: HTMLElement) => void;
  readonly onLocalScope: () => void;
  readonly onReturnGlobal: () => void;
  readonly onSearchChange: (value: string) => void;
  readonly onSearchEnter: () => boolean;
  readonly onSearchStep: (step: -1 | 1) => boolean;
  readonly onShowLinks: () => void;
  readonly onSubtreeScope: () => void;
}

let nextGraphLabel = 0;

// Obsidian stores tooltip text in aria-label. Reference the visible caption so
// voice control and assistive technology keep its name when the tooltip changes.
function captionButton(button: HTMLElement, text: string): void {
  const caption = button.createSpan({ text });
  caption.id = `folder-nodes-graph-caption-${++nextGraphLabel}`;
  button.setAttribute("aria-labelledby", caption.id);
}

export function describeGraphButton(button: HTMLElement, description: string): void {
  setTooltip(button, description);
  button.setAttribute("aria-description", description);
}

export function renderNodeGraphToolbar(
  container: HTMLElement,
  model: NodeGraphToolbarModel,
  labels: NodeGraphToolbarLabels,
  actions: NodeGraphToolbarActions,
): HTMLElement {
  const group = container.createDiv({ cls: "folder-nodes-node-graph-controls" });
  const toolbar = group.createDiv({ cls: "folder-nodes-node-graph-toolbar" });
  const primary = toolbar.createDiv({ cls: "folder-nodes-node-graph-toolbar-primary" });
  const secondary = toolbar.createDiv({ cls: "folder-nodes-node-graph-toolbar-secondary" });
  primary.createDiv({ cls: "folder-nodes-node-graph-title", text: labels.nodeGraph });

  const searchHost = primary.createDiv({ cls: "folder-nodes-node-graph-search" });
  const search = new SearchComponent(searchHost.createDiv({ cls: "folder-nodes-node-graph-search-field" }))
    .setPlaceholder(labels.findNode)
    .setValue(model.searchQuery)
    .onChange(actions.onSearchChange);
  search.inputEl.setAttribute("aria-label", labels.findNode);
  let composing = false;
  search.inputEl.addEventListener("compositionstart", () => { composing = true; });
  search.inputEl.addEventListener("compositionend", () => { composing = false; });
  searchHost.addEventListener("keydown", (event) => {
    // Some IMEs report 229 on their final keydown after clearing isComposing.
    if (composing || event.isComposing || Reflect.get(event, "keyCode") === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      search.inputEl.focus({ preventScroll: true });
      search.setValue("");
      actions.onSearchChange("");
      return;
    }
    if (event.target !== search.inputEl || event.key !== "Enter" || event.altKey || event.ctrlKey || event.metaKey) return;
    const handled = event.shiftKey ? actions.onSearchStep(-1) : actions.onSearchEnter();
    if (handled) event.preventDefault();
  });
  setTooltip(search.inputEl, labels.findNode);
  search.clearButtonEl.setAttribute("aria-label", labels.clearSearch);
  search.clearButtonEl.addClass("folder-nodes-node-graph-search-clear");
  setTooltip(search.clearButtonEl, labels.clearSearch);
  searchHost.createSpan({ cls: "folder-nodes-node-graph-search-status", attr: { "aria-hidden": "true" } });
  searchHost.createSpan({ cls: "folder-nodes-node-graph-search-announcement", attr: { role: "status", "aria-atomic": "true" } });
  const steps = searchHost.createDiv({ cls: "folder-nodes-node-graph-search-steps" });
  for (const [step, icon] of [[-1, "chevron-up"], [1, "chevron-down"]] as const) {
    const button = steps.createEl("button", {
      cls: "clickable-icon",
      attr: { "data-node-graph-search-step": String(step), type: "button" },
    });
    setIcon(button, icon);
    button.addEventListener("click", () => actions.onSearchStep(step));
  }
  updateSearchStepLabels(toolbar, labels);
  updateNodeGraphSearchResults(toolbar, model.searchResults);

  const linksToggle = primary.createEl("button", {
    cls: `folder-nodes-node-graph-links-toggle${model.showLinks ? " is-active" : ""}`,
    attr: {
      "aria-checked": String(model.showLinks),
      "aria-label": labels.showLinksTooltip,
      role: "switch",
      type: "button",
    },
  });
  captionButton(linksToggle, labels.showLinks);
  linksToggle.createSpan({
    cls: "folder-nodes-node-graph-toggle-track",
    attr: { "aria-hidden": "true" },
  });
  describeGraphButton(linksToggle, labels.showLinksTooltip);
  linksToggle.addEventListener("click", actions.onShowLinks);

  updateLinkSummary(primary, model, labels);

  const scope = toolbar.createDiv({
    cls: "folder-nodes-node-graph-scope",
    attr: { role: "group", "aria-label": labels.scope, "data-node-graph-scope": model.scopeMode },
  });
  secondary.append(scope);
  scope.createSpan({ cls: "folder-nodes-node-graph-scope-path", text: model.scopeLabel });
  scopeButton(scope, labels.globalScope, labels.globalScopeTooltip, actions.onReturnGlobal, model.scopeMode === "global");
  scopeButton(scope, labels.subtreeScope, labels.subtreeScopeTooltip, actions.onSubtreeScope, model.focusPath === null, "subtree", labels.selectNodeFirst);
  scopeButton(scope, labels.localScope, labels.localScopeTooltip, actions.onLocalScope, model.focusPath === null, "local", labels.selectNodeFirst);

  const range = secondary.createEl("button", {
    cls: "folder-nodes-node-graph-range-button",
    attr: { "aria-haspopup": "menu", "aria-label": labels.expandRangeTooltip, type: "button" },
  });
  captionButton(range, labels.expandRange);
  setIcon(range.createSpan({ cls: "folder-nodes-node-graph-range-chevron" }), "chevron-down");
  describeGraphButton(range, labels.expandRangeTooltip);
  range.addEventListener("click", () => actions.onExpansionMenu(range));

  const dimension = primary.createDiv({
    cls: "folder-nodes-node-graph-switch",
    attr: { role: "group", "aria-label": labels.dimension, "data-node-graph-switch": "dimension" },
  });
  for (const mode of ["2d", "3d"] as const) {
    switchButton(dimension, mode.toUpperCase(), model.dimension === mode, labels.dimension, () => actions.onDimension(mode));
  }

  const viewport = primary.createDiv({
    cls: "folder-nodes-node-graph-viewport-controls",
    attr: { role: "group", "aria-label": labels.viewportHelp },
  });
  const zoomOut = viewport.createEl("button", {
    cls: "clickable-icon",
    attr: { "aria-label": labels.zoomOut, "data-node-graph-action": "zoom-out", type: "button" },
  });
  setIcon(zoomOut, "minus");
  setTooltip(zoomOut, labels.zoomOut);

  const zoomReset = viewport.createEl("button", {
    cls: "folder-nodes-node-graph-zoom-level",
    text: "100%",
    attr: { "aria-label": labels.zoomLevel, "data-node-graph-action": "zoom-reset", type: "button" },
  });
  setTooltip(zoomReset, labels.zoomReset);

  const zoomIn = viewport.createEl("button", {
    cls: "clickable-icon",
    attr: { "aria-label": labels.zoomIn, "data-node-graph-action": "zoom-in", type: "button" },
  });
  setIcon(zoomIn, "plus");
  setTooltip(zoomIn, labels.zoomIn);

  const fit = viewport.createEl("button", {
    cls: "clickable-icon",
    attr: { "aria-label": labels.fitGraph, "data-node-graph-action": "fit", type: "button" },
  });
  setIcon(fit, "maximize-2");
  setTooltip(fit, labels.fitGraph);

  const help = viewport.createSpan({
    cls: "folder-nodes-node-graph-viewport-help",
    attr: { "aria-label": labels.viewportHelp, role: "img", tabindex: "0" },
  });
  setIcon(help, "circle-help");
  setTooltip(help, labels.viewportHelp);
  viewport.createSpan({ cls: "folder-nodes-node-graph-zoom-announcement", attr: { role: "status", "aria-atomic": "true" } });
  return toolbar;
}

export function updateNodeGraphToolbar(
  toolbar: HTMLElement,
  model: NodeGraphToolbarModel,
  labels: NodeGraphToolbarLabels,
): void {
  toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-title")?.setText(labels.nodeGraph);
  const search = toolbar.querySelector<HTMLInputElement>(".folder-nodes-node-graph-search input");
  if (search !== null) {
    if (search.value !== model.searchQuery) search.value = model.searchQuery;
    search.placeholder = labels.findNode;
    search.setAttribute("aria-label", labels.findNode);
    setTooltip(search, labels.findNode);
  }
  const clearSearch = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-search-clear");
  if (clearSearch !== null) {
    clearSearch.setAttribute("aria-label", labels.clearSearch);
    setTooltip(clearSearch, labels.clearSearch);
  }
  updateSearchStepLabels(toolbar, labels);
  updateNodeGraphSearchResults(toolbar, model.searchResults);
  const links = toolbar.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-links-toggle");
  if (links !== null) {
    links.toggleClass("is-active", model.showLinks);
    links.setAttribute("aria-checked", String(model.showLinks));
    links.setAttribute("aria-label", labels.showLinksTooltip);
    links.querySelector<HTMLElement>(":scope > span")?.setText(labels.showLinks);
    describeGraphButton(links, labels.showLinksTooltip);
  }
  const primary = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-toolbar-primary");
  if (primary !== null) updateLinkSummary(primary, model, labels);
  const scope = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-scope");
  if (scope !== null) {
    scope.dataset.nodeGraphScope = model.scopeMode;
    scope.setAttribute("aria-label", labels.scope);
    scope.querySelector<HTMLElement>(".folder-nodes-node-graph-scope-path")?.setText(model.scopeLabel);
    const global = scope.querySelector<HTMLButtonElement>(".folder-nodes-node-graph-scope-button");
    if (global !== null) {
      global.querySelector<HTMLElement>("span")?.setText(labels.globalScope);
      global.disabled = model.scopeMode === "global";
      global.setAttribute("aria-label", labels.globalScopeTooltip);
      describeGraphButton(global, labels.globalScopeTooltip);
    }
    scope.querySelector<HTMLElement>("[data-node-graph-scope-action='subtree'] span")?.setText(labels.subtreeScope);
    scope.querySelector<HTMLElement>("[data-node-graph-scope-action='local'] span")?.setText(labels.localScope);
  }
  const range = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-range-button");
  if (range !== null) {
    range.querySelector<HTMLElement>(":scope > span")?.setText(labels.expandRange);
    range.setAttribute("aria-label", labels.expandRangeTooltip);
    describeGraphButton(range, labels.expandRangeTooltip);
  }
  const dimension = toolbar.querySelector<HTMLElement>("[data-node-graph-switch='dimension']");
  if (dimension !== null) {
    dimension.setAttribute("aria-label", labels.dimension);
    for (const button of dimension.querySelectorAll<HTMLElement>(".folder-nodes-node-graph-switch-button")) {
      const active = button.textContent?.toLowerCase() === model.dimension;
      button.toggleClass("is-active", active);
      button.setAttribute("aria-pressed", String(active));
      setTooltip(button, `${button.textContent ?? ""} ${labels.dimension}`);
    }
  }
  for (const [action, description] of [["zoom-out", labels.zoomOut], ["zoom-in", labels.zoomIn], ["fit", labels.fitGraph]] as const) {
    const button = toolbar.querySelector<HTMLElement>(`[data-node-graph-action='${action}']`);
    if (button === null) continue;
    button.setAttribute("aria-label", description);
    setTooltip(button, description);
  }
  const reset = toolbar.querySelector<HTMLElement>("[data-node-graph-action='zoom-reset']");
  if (reset !== null) setTooltip(reset, labels.zoomReset);
  const viewport = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-viewport-controls");
  viewport?.setAttribute("aria-label", labels.viewportHelp);
  const help = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-viewport-help");
  if (help !== null) {
    help.setAttribute("aria-label", labels.viewportHelp);
    setTooltip(help, labels.viewportHelp);
  }
}

export function updateNodeGraphSearchResults(toolbar: HTMLElement, results: NodeGraphToolbarSearchResults): void {
  const status = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-search-status");
  if (status !== null && status.textContent !== results.status) status.setText(results.status);
  const announcement = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-search-announcement");
  if (announcement !== null && announcement.textContent !== results.announcement) announcement.setText(results.announcement);
  const steps = toolbar.querySelector<HTMLElement>(".folder-nodes-node-graph-search-steps");
  if (steps === null) return;
  if ((!results.canNavigate || results.status === "") && steps.contains(toolbar.ownerDocument.activeElement)) {
    toolbar.querySelector<HTMLInputElement>(".folder-nodes-node-graph-search-field input")?.focus();
  }
  steps.hidden = results.status === "";
  for (const button of steps.querySelectorAll<HTMLButtonElement>("button")) button.disabled = !results.canNavigate;
}

function updateSearchStepLabels(toolbar: HTMLElement, labels: NodeGraphToolbarLabels): void {
  for (const [step, name] of [[-1, labels.previousMatch], [1, labels.nextMatch]] as const) {
    const button = toolbar.querySelector<HTMLButtonElement>(`[data-node-graph-search-step='${step}']`);
    if (button === null) continue;
    button.setAttribute("aria-label", name);
    setTooltip(button, name);
  }
}

function updateLinkSummary(primary: HTMLElement, model: NodeGraphToolbarModel, labels: NodeGraphToolbarLabels): void {
  let summary = primary.querySelector<HTMLElement>(".folder-nodes-node-graph-link-summary");
  if (!model.showLinks) { summary?.remove(); return; }
  if (summary === null) {
    summary = primary.createSpan({ cls: "folder-nodes-node-graph-link-summary", attr: { role: "status" } });
    summary.createSpan({ cls: "folder-nodes-node-graph-link-swatch", attr: { "aria-hidden": "true" } });
    summary.createSpan({ cls: "folder-nodes-node-graph-link-summary-text" });
  }
  summary.toggleClass("is-empty", model.visibleLinks === 0);
  summary.querySelector<HTMLElement>(".folder-nodes-node-graph-link-summary-text")?.setText(
    model.visibleLinks === 0 ? labels.noLinks : model.linkSummary,
  );
}

function switchButton(
  container: HTMLElement,
  text: string,
  active: boolean,
  dimensionLabel: string,
  onClick: () => void,
): void {
  const button = container.createEl("button", {
    cls: `folder-nodes-node-graph-switch-button${active ? " is-active" : ""}`,
    text,
    attr: { "aria-pressed": String(active) },
  });
  setTooltip(button, `${text} ${dimensionLabel}`);
  button.addEventListener("click", onClick);
}

function scopeButton(
  container: HTMLElement,
  text: string,
  tooltip: string,
  onClick: () => void,
  disabled = false,
  action: "local" | "subtree" | null = null,
  selectNodeFirst = "",
): void {
  const button = container.createEl("button", {
    cls: "folder-nodes-node-graph-scope-button",
    attr: { type: "button", ...(action === null ? {} : { "data-node-graph-scope-action": action }) },
  });
  captionButton(button, text);
  button.disabled = disabled;
  const description = disabled && action !== null ? selectNodeFirst : tooltip;
  button.setAttribute("aria-label", description);
  button.title = description;
  describeGraphButton(button, description);
  button.addEventListener("click", onClick);
}
