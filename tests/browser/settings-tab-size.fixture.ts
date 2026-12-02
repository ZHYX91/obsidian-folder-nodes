import "../setup/obsidian-dom";
import { DocumentEventRegistry } from "../../src/app/document-event-registry";
import { RuntimeStyles } from "../../src/ui/runtime-styles";
import { LabeledSetting } from "../../src/ui/labeled-setting";
import { addSettingsTabArrows } from "../../src/ui/settings-tab-arrows";
import { setLanguage, t } from "../../src/ui/i18n";

function mountTabs(width: number, direction: "ltr" | "rtl", hidden = false) {
  const root = document.createElement("div");
  root.className = "folder-nodes-settings";
  root.dir = direction;
  root.hidden = hidden;
  root.style.width = width + "px";
  const tabs = document.createElement("div");
  tabs.className = "folder-nodes-tabs";
  tabs.setAttribute("role", "tablist");
  for (const label of ["General", "Management", "Icons & appearance", "Selection & naming", "Node Graph"]) {
    const tab = document.createElement("button");
    tab.className = "folder-nodes-tab";
    tab.classList.toggle("is-active", label === "Node Graph");
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(label === "Node Graph"));
    tab.textContent = label;
    tabs.append(tab);
  }
  root.append(tabs);
  document.body.append(root);
  const cleanup = addSettingsTabArrows(tabs, direction, "Earlier", "More");
  return { root, tabs, remove() { cleanup(); root.remove(); } };
}

function measureTabs(width: number, direction: "ltr" | "rtl") {
  const { root, tabs, remove } = mountTabs(width, direction);
  try {
    return {
      coarse: matchMedia("(pointer: coarse)").matches,
      heights: Array.from(tabs.children, (tab) => tab.getBoundingClientRect().height),
      arrows: Array.from(root.querySelectorAll(".folder-nodes-tab-arrow"), (arrow) => {
        const rect = arrow.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }).filter((rect) => rect.width > 0),
    };
  } finally {
    remove();
  }
}

function afterLayout(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function checkTabReveal(direction: "ltr" | "rtl", opening: "hidden" | "wide" | "overflowing") {
  const external = document.createElement("button");
  document.body.append(external);
  external.focus();
  const { root, tabs, remove } = mountTabs(opening === "wide" ? 900 : 310, direction, opening === "hidden");
  try {
    // Let initial observers settle before making the component visible or narrower.
    await afterLayout();
    root.hidden = false;
    root.style.width = "220.5px";
    await afterLayout();
    const viewport = tabs.getBoundingClientRect();
    const active = tabs.querySelector('[aria-selected="true"]')!.getBoundingClientRect();
    const revealed = active.left >= viewport.left - 1 && active.right <= viewport.right + 1;
    const previous = root.querySelector<HTMLButtonElement>('[aria-label="Earlier"]')!;
    for (let step = 0; step < tabs.childElementCount && !previous.disabled; step++) {
      previous.click();
      await afterLayout();
    }
    root.style.width = "210.5px";
    await afterLayout();
    return { revealed, keptPage: Math.abs(tabs.scrollLeft) <= 1 && previous.disabled,
      keptFocus: document.activeElement === external, selected: tabs.querySelector('[aria-selected="true"]')?.textContent };
  } finally {
    remove();
    external.remove();
  }
}

// The browser runner samples the actual two pixel rows of both tab borders.
function mountTabPaintSample() {
  const { root, tabs } = mountTabs(900, "ltr");
  root.style.setProperty("--interactive-accent", "#6242aa");
  root.style.setProperty("--background-modifier-border", "#bbb");
  return [".is-active", ":not(.is-active)"].map(state => {
    const rect = tabs.querySelector(`button${state}`)!.getBoundingClientRect();
    return { x: Math.floor(rect.left + rect.width / 2), y: Math.floor(rect.bottom) - 2 };
  });
}

function measureNarrowFields(direction: "ltr" | "rtl") {
  const root = document.createElement("div");
  root.className = "folder-nodes-settings";
  root.style.cssText = "width:260px;font:20px sans-serif";
  root.dir = direction;
  const panel = document.createElement("div");
  panel.className = "folder-nodes-tab-panel";
  root.append(panel);
  document.body.append(root);
  const host = root.createEl("style");
  host.textContent = `
    .setting-item,.setting-item-control{display:flex;align-items:center;justify-content:space-between}
    .setting-item button{font:inherit;white-space:nowrap}
    .setting-item-control select.is-measuring{position:absolute;visibility:hidden;width:max-content}
  `;
  try {
    const selection = new LabeledSetting(panel).setName("Sprache");
    selection.addDropdown((dropdown) => dropdown.addOptions({ auto: "Obsidian-Sprache verwenden" }).setValue("auto"));
    const mirror = selection.controlEl.querySelector("select")!.cloneNode(true) as HTMLSelectElement;
    mirror.className = "dropdown is-measuring";
    mirror.style.font = "26px sans-serif";
    selection.controlEl.append(mirror);
    new LabeledSetting(panel).setName("Ajouter une règle")
      .addButton((button) => button.setButtonText("Ajouter un chemin"))
      .addButton((button) => button.setButtonText("Ajouter une règle de début de nom"));
    const preview = panel.createDiv({ cls: "folder-nodes-emoji-font-preview" });
    preview.createSpan({ cls: "folder-nodes-emoji-font-preview-sample", text: "📔🫠🩷👨‍👩‍👧‍👦🏳️‍🌈".repeat(6) });
    const support = new LabeledSetting(panel).setName("Hilfe und Support").setClass("folder-nodes-settings-support");
    support.controlEl.style.inlineSize = "150px";
    const guide = support.controlEl.createEl("a", { text: "Benutzerhandbuch", cls: "external-link" });
    guide.style.cssText = "font:20px sans-serif;padding-inline-end:.9em";
    const link = guide.getBoundingClientRect();
    const area = support.controlEl.getBoundingClientRect();
    const frame = panel.getBoundingClientRect();
    return {
      overflow: panel.scrollWidth - panel.clientWidth,
      allActionsVisible: Array.from(panel.querySelectorAll("button")).every((button) => {
        const box = button.getBoundingClientRect();
        return box.left >= frame.left - 1 && box.right <= frame.right + 1;
      }),
      measuredLabel: mirror.offsetWidth,
      guideFits: link.left >= area.left - 1 && link.right <= area.right + 1 && guide.scrollWidth <= guide.clientWidth + 1,
    };
  } finally { root.remove(); }
}

function measureToggleRows(width: number, fontSize: number, language: "en" | "de" | "ar", retainForScreenshot = false) {
  const root = document.createElement("div");
  root.className = "folder-nodes-settings";
  root.style.cssText = `width:${width}px;font:${fontSize}px sans-serif`;
  root.dir = language === "ar" ? "rtl" : "ltr";
  const panel = root.createDiv({ cls: "folder-nodes-tab-panel" });
  document.body.append(root);
  // The supported 1.12 host lets both columns shrink. Its visible switch does
  // not shrink with the control wrapper; a plain checkbox mock hides this risk.
  root.createEl("style").textContent = `
    .setting-item { display:flex;align-items:center;padding:16px; }
    .setting-item-info { flex:1 1 auto;min-width:0; }
    .setting-item-control { display:flex;align-items:center;justify-content:flex-end;flex:1 1 auto; }
    .setting-item-control .checkbox-container { flex-shrink:0;width:40px;height:24px; }
  `;
  setLanguage(language);
  try {
    return (["applyHiddenNodes", "enableHomepage"] as const).map((key) => {
      const row = new LabeledSetting(panel).setName(t(key)).setDesc(t(`${key}Desc`)).addSwitch(false, () => {});
      row.settingEl.classList.add("mod-toggle");
      const checkbox = row.controlEl.querySelector("input")!;
      const switchEl = row.controlEl.createDiv({ cls: "checkbox-container" });
      switchEl.append(checkbox);
      const info = row.infoEl.getBoundingClientRect();
      const control = row.controlEl.getBoundingClientRect();
      const toggle = switchEl.getBoundingClientRect();
      const frame = row.settingEl.getBoundingClientRect();
      return {
        key, wrapperWidth: control.width, toggleWidth: toggle.width,
        textGap: root.dir === "rtl" ? info.left - toggle.right : toggle.left - info.right,
        contained: toggle.left >= frame.left && toggle.right <= frame.right,
      };
    });
  } finally { setLanguage("auto"); if (!retainForScreenshot) root.remove(); }
}

function checkWorkspaceDocumentLifecycle() {
  const styles = new RuntimeStyles("body { --folder-nodes-lifecycle-test: active; }");
  let clicks = 0;
  const events = new DocumentEventRegistry(() => { clicks += 1; });
  const frame = document.createElement("iframe");
  const inert = document.implementation.createHTMLDocument();
  const click = (target: Document) => target.dispatchEvent(new MouseEvent("click"));
  try {
    document.body.append(frame);
    const original = frame.contentDocument!;
    styles.reconcile([document, original]);
    events.reconcile([document, original]);
    click(original);
    const owned = original.adoptedStyleSheets.at(-1);
    frame.remove();
    document.body.append(frame);
    const replacement = frame.contentDocument!;
    const documents = [inert, original, replacement, document];
    styles.reconcile(documents);
    events.reconcile(documents);
    styles.reconcile(documents);
    events.reconcile(documents);
    events.add(inert);
    click(inert);
    click(original);
    click(replacement);
    return {
      detached: original.defaultView === null && original !== replacement,
      inertInstalled: styles.install(inert),
      released: !original.adoptedStyleSheets.some((sheet) => sheet === owned),
      restored: replacement.defaultView!.getComputedStyle(replacement.body)
        .getPropertyValue("--folder-nodes-lifecycle-test").trim(),
      replacementSheets: replacement.adoptedStyleSheets.length,
      clicks,
    };
  } finally {
    events.clear();
    styles.removeAll();
    frame.remove();
  }
}

Object.assign(window, { measureTabs, checkTabReveal, mountTabPaintSample, measureNarrowFields, measureToggleRows, checkWorkspaceDocumentLifecycle });
