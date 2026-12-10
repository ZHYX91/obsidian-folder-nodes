import assert from "node:assert/strict";
import { withBrowserFixture } from "./browser-fixture.mjs";

await withBrowserFixture({
  entry: "tests/browser/graph-keyboard.fixture.ts",
  stylesheet: "src/ui/node-graph.css",
  ready: "Boolean(window.graphKeyboard)",
}, async ({ send, evaluate }) => {
  for (const kind of ["dom-handle", "overlay-handle"]) {
    const before = await evaluate(`window.graphKeyboard.prepare("${kind}", "unbound", {language: "en", width: 680, secondaryWindow: true})`);
    assert.ok(before.focused && before.foreignTarget, `${kind} must be focused in a genuinely independent realm`);
    const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
    await send("Input.dispatchKeyEvent", { ...enter, type: "keyDown", text: "\r", unmodifiedText: "\r" });
    await send("Input.dispatchKeyEvent", { ...enter, type: "keyUp" });
    const after = await evaluate("window.graphKeyboard.state()");
    assert.notEqual(after.expanded, before.expanded, `${kind} did not toggle in the secondary window`);
    assert.equal(after.handleFocused, true, `${kind} did not restore focus in the secondary window`);
  }
  await evaluate("window.graphKeyboard.close()");
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 780, deviceScaleFactor: 1, mobile: false });
  for (const language of ["ar", "de"]) {
    await evaluate(`window.graphKeyboard.prepare("dom", "unbound", {language: "${language}", width: 360})`);
    const summary = await evaluate(`(() => {
      document.querySelector(".folder-nodes-node-graph-links-toggle").click();
      const status = document.querySelector(".folder-nodes-node-graph-link-summary");
      const primary = status.parentElement.getBoundingClientRect();
      const bounds = status.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(status.querySelector(".folder-nodes-node-graph-link-summary-text"));
      return { text: status.textContent, insideToolbar: bounds.left >= primary.left - 1 && bounds.right <= primary.right + 1,
        fits: [...text.getClientRects()].every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1) };
    })()`);
    assert.ok(summary.text && summary.insideToolbar && summary.fits, `${language} graph status is clipped: ${JSON.stringify(summary)}`);
  }
  for (const coarse of [false, true]) {
    await send("Emulation.setTouchEmulationEnabled", { enabled: coarse, maxTouchPoints: 1 });
    for (const [width, height] of [[260, 150], [240, 120]]) {
      await evaluate(`window.graphKeyboard.prepare("dom", "unbound", {language: "en", width: ${width}, height: ${height}, blockedPlacement: true})`);
      const shortPane = await evaluate(`(() => {
        const rearrange = document.querySelector(".folder-nodes-node-graph-rearrange");
        rearrange.click();
        const toolbar = document.querySelector(".folder-nodes-node-graph-toolbar");
        const zoomOut = toolbar.querySelector("[data-node-graph-action='zoom-out']");
        zoomOut.focus();
        const button = zoomOut.getBoundingClientRect(), bounds = toolbar.getBoundingClientRect();
        const status = document.querySelector(".folder-nodes-node-graph-placement-status").getBoundingClientRect();
        const surface = document.querySelector(".folder-nodes-node-graph-scroll").getBoundingClientRect();
        return { canvas: surface.height, scrolls: toolbar.scrollTop > 0, toolbarFits: toolbar.scrollWidth <= toolbar.clientWidth + 1,
          moveTarget: rearrange.getBoundingClientRect().height, zoomTarget: button.height,
          showsZoom: button.top >= bounds.top - 1 && button.bottom <= bounds.bottom + 1,
          showsStatus: status.height > 0 && status.top >= bounds.bottom - 1 && status.bottom <= surface.top + 1 };
      })()`);
      assert.ok(shortPane.canvas >= height * 0.42 && shortPane.scrolls && shortPane.toolbarFits && shortPane.showsZoom && shortPane.showsStatus,
        `Short graph ${width}×${height} (touch ${coarse}) must retain its map, toolbar and status: ${JSON.stringify(shortPane)}`);
      if (coarse) assert.ok(shortPane.moveTarget >= 44 && shortPane.zoomTarget >= 44, "Short graph controls retain full-size touch targets");
    }
  }
  await send("Emulation.setTouchEmulationEnabled", { enabled: false, maxTouchPoints: 1 });
  await evaluate('window.graphKeyboard.prepare("dom", "unbound", {language: "en", width: 320, height: 260, blockedPlacement: true})');
  const graphFeedback = await evaluate(`(() => {
    const selected = document.querySelector("[data-node-path='Work'] .folder-nodes-node-graph-node-body");
    const selection = selected.getAttribute("aria-current");
    const search = document.querySelector(".folder-nodes-node-graph-search input");
    search.value = "Work";
    search.dispatchEvent(new Event("input"));
    const first = document.querySelector(".folder-nodes-node-graph-search-announcement").textContent;
    document.querySelector("[data-node-graph-search-step='1']").click();
    const next = document.querySelector(".folder-nodes-node-graph-search-announcement").textContent;
    document.querySelector("[data-node-graph-action='zoom-in']").click();
    const zoom = document.querySelector(".folder-nodes-node-graph-zoom-announcement").textContent;
    document.querySelector(".folder-nodes-node-graph-rearrange").click();
    const source = document.querySelector("[data-node-path='Work'] .folder-nodes-node-graph-node-body");
    const target = document.querySelector("[data-node-path='Target']");
    const bounds = target.getBoundingClientRect();
    const dataTransfer = new DataTransfer();
    source.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer }));
    target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer,
      clientX: bounds.x + bounds.width / 2, clientY: bounds.y + bounds.height / 2 }));
    const feedback = document.querySelector(".folder-nodes-node-graph-placement-status");
    return { selection, first, next, zoom, displayedZoom: document.querySelector("[data-node-graph-action='zoom-reset']").textContent,
      blocked: feedback.classList.contains("is-error"), feedback: feedback.textContent };
  })()`);
  assert.equal(graphFeedback.selection, "true");
  assert.match(graphFeedback.first, /1 of 3\. Work$/);
  assert.match(graphFeedback.next, /2 of 3\. Work\/A$/);
  assert.ok(graphFeedback.zoom.includes(graphFeedback.displayedZoom));
  assert.ok(graphFeedback.blocked && graphFeedback.feedback.includes("A node named Work already exists in Target"));
  await send("Emulation.clearDeviceMetricsOverride");
  await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 780, deviceScaleFactor: 1, mobile: false });
  for (const width of [240, 360]) {
    await evaluate(`window.graphKeyboard.prepare("dom", "unbound", {language: "de", width: ${width}})`);
    const layout = await evaluate(`(() => {
      const toolbar = document.querySelector(".folder-nodes-node-graph-toolbar");
      const title = toolbar.querySelector(".folder-nodes-node-graph-title");
      const input = toolbar.querySelector("input[type=search]");
      input.value = "no matching node";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      const status = toolbar.querySelector(".folder-nodes-node-graph-search-status");
      const bounds = toolbar.getBoundingClientRect();
      const controls = [...toolbar.querySelectorAll("button, input, .folder-nodes-node-graph-search-status")];
      return {
        width: bounds.width,
        titleHidden: getComputedStyle(title).display === "none",
        empty: status.textContent,
        fits: controls.every(control => {
          const rect = control.getBoundingClientRect();
          return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
        }),
        steps: [...toolbar.querySelectorAll("[data-node-graph-search-step]")].map(button => {
          const rect = button.getBoundingClientRect();
          return [rect.width, rect.height];
        }),
      };
    })()`);
    assert.equal(layout.width, width);
    assert.equal(layout.titleHidden, true);
    assert.equal(layout.empty, "Keine Treffer");
    assert.ok(layout.fits, `Graph controls overflow a ${width}px pane in a wide window: ${JSON.stringify(layout)}`);
    assert.deepEqual(layout.steps, [[36, 36], [36, 36]]);
  }
  await send("Emulation.clearDeviceMetricsOverride");
  await evaluate('window.graphKeyboard.prepare("dom", "unbound")');
  const labels = await evaluate(`Array.from(document.querySelectorAll(
    ".folder-nodes-node-graph-links-toggle, .folder-nodes-node-graph-range-button, .folder-nodes-node-graph-scope-button"
  ), button => ({ name: button.textContent.trim(), description: button.dataset.tooltip }))`);
  assert.equal(labels.length, 5);
  const { nodes } = await send("Accessibility.getFullAXTree");
  for (const label of labels) {
    const control = nodes.find((entry) => ["button", "switch"].includes(entry.role.value) && entry.name?.value === label.name);
    assert.equal(control?.description?.value, label.description, `Missing visible name or help for ${label.name}`);
  }
  const results = [];
  for (const kind of ["dom", "canvas", "overlay", "dom-handle", "overlay-handle"]) {
    for (const parent of ["handled", "declined", "unbound"]) {
      for (const key of ["Enter", " "]) {
      for (const modifiers of [0, 1, 8, 2, 4, 6, 9, 3, 10]) {
        const before = await evaluate(`window.graphKeyboard.prepare(${JSON.stringify(kind)},${JSON.stringify(parent)})`);
        assert.equal(before.focused, true, `${kind} target must actually own focus`);
        const code = key === "Enter" ? "Enter" : "Space";
        const keyCode = key === "Enter" ? 13 : 32;
        const text = key === "Enter" ? "\r" : " ";
        await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: keyCode,
          nativeVirtualKeyCode: keyCode, modifiers, text, unmodifiedText: text });
        await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode, modifiers });
        await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
        const after = await evaluate("window.graphKeyboard.state()");
        assert.ok(after.keys.length > 0 && after.keys.every((event) => event.trusted), "Use browser-trusted key events, not DOM dispatchEvent");
        const handle = kind.endsWith("handle");
        const modOpen = key === "Enter" && (modifiers === 2 || modifiers === 4);
        const supported = handle ? modifiers === 0 || modifiers === 1 : (modifiers === 0 && (key === "Enter" || kind !== "dom")) || modOpen;
        const intercepted = parent === "handled" && (handle ? key !== "Enter" || modifiers !== 1 : !modOpen);
        if (handle) {
          assert.equal(after.opens.length, 0);
          if (supported && !intercepted) {
            assert.notEqual(after.expanded, before.expanded, `native default or branch activation missing: ${kind}/${parent}/${modifiers}`);
            if (modifiers === 0) assert.ok(after.clicks.some((event) => event.trusted && event.detail === 0), "plain handle Enter must produce a trusted default click");
          } else assert.equal(after.expanded, before.expanded, `unsupported native click toggled: ${JSON.stringify({ kind, parent, modifiers, after })}`);
        } else if (supported && !intercepted) {
          assert.deepEqual(after.opens, [{ path: "Work", newLeaf: modifiers !== 0 }], `${kind}/${parent}/${modifiers}`);
        } else assert.equal(after.opens.length, 0, `unsupported chord opened: ${kind}/${parent}/${modifiers}`);
        if (kind === "dom" && key === " " && modifiers === 0 && !intercepted) {
          assert.ok(after.clicks.some((event) => event.trusted && event.detail === 0), "DOM Space must retain the native button click without opening");
        }
        results.push({ kind, parent, key, modifiers, opens: after.opens.length, defaultClicks: after.clicks });
      }
      }
    }
  }
  await evaluate("window.graphKeyboard.close()");
  process.stdout.write(`${JSON.stringify({ passed: true, checks: results.length, engine: await evaluate("navigator.userAgent"), results })}\n`);
});
