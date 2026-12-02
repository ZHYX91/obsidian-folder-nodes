import assert from "node:assert/strict";
import { withBrowserFixture } from "./browser-fixture.mjs";

await withBrowserFixture({
  entry: "tests/browser/settings-tab-size.fixture.ts",
  stylesheet: "src/ui/styles.css",
  ready: "typeof window.measureTabs === 'function'",
}, async ({ send, evaluate }) => {
  let toggleRowsChecked = 0;
  assert.deepEqual(await evaluate("window.checkWorkspaceDocumentLifecycle()"), {
    detached: true, inertInstalled: false, released: true, restored: "active", replacementSheets: 1, clicks: 2,
  });
  for (const touch of [false, true]) {
    await send("Emulation.setTouchEmulationEnabled", { enabled: touch });
    for (const language of ["en", "de", "ar"]) {
      for (const width of [260, 360, 610]) {
        for (const fontSize of [14, 20]) {
          const rows = await evaluate(`window.measureToggleRows(${width}, ${fontSize}, "${language}")`);
          for (const row of rows) {
            const detail = `${language}, ${width}px, ${fontSize}px text, ${touch ? "coarse" : "fine"} pointer: ${JSON.stringify(row)}`;
            assert.ok(row.wrapperWidth >= row.toggleWidth - 1, "Toggle wrapper must reserve its visible width: " + detail);
            assert.ok(row.textGap >= -1 && row.contained, "Settings text and visible toggle must not overlap: " + detail);
            toggleRowsChecked += 1;
          }
        }
      }
    }
    for (const direction of ["ltr", "rtl"]) {
      const fields = await evaluate(`window.measureNarrowFields("${direction}")`);
      assert.ok(fields.overflow <= 1 && fields.allActionsVisible && fields.guideFits, JSON.stringify(fields));
      assert.ok(fields.measuredLabel > 260, "A long dropdown must keep its natural measurement");
      for (const opening of ["wide", "hidden", "overflowing"]) {
        const check = await evaluate(`window.checkTabReveal("${direction}", "${opening}")`);
        assert.deepEqual(check, { revealed: true, keptPage: true, keptFocus: true, selected: "Node Graph" },
          `${direction}, ${opening} opening, ${touch ? "coarse" : "fine"} pointer`);
      }
      for (const width of [900, 300]) {
        const result = await evaluate(`window.measureTabs(${width}, "${direction}")`);
        const layout = `${direction}, ${width}px, ${touch ? "coarse" : "fine"} pointer`;
        assert.equal(result.coarse, touch, layout);
        const arrowSize = touch ? 44 : 32;
        const minimumArrowHeight = touch ? 44 : 34;
        assert.deepEqual(result.arrows.map(({ width }) => width), width === 900 ? [] : [arrowSize], layout);
        assert.ok(result.arrows.every(({ height }) => height >= minimumArrowHeight),
          layout + ": visible paging arrows must be at least " + minimumArrowHeight + "px high");
        assert.equal(result.heights.length, 5, layout);
        const minimum = touch ? 44 : 34;
        assert.ok(result.heights.every((height) => height >= minimum),
          `${layout}: all tabs must be at least ${minimum}px high, got ${result.heights.join(", ")}`);
      }
    }
  }

  const [active, inactive] = await evaluate("window.mountTabPaintSample()");
  async function pixel(position, offset) {
    const clip = { x: position.x, y: position.y + offset, width: 1, height: 1, scale: 1 };
    return (await send("Page.captureScreenshot", { format: "png", clip })).data;
  }
  for (const mode of ["none", "active"]) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: mode }] });
    assert.equal(await evaluate("matchMedia('(forced-colors: active)').matches"), mode === "active");
    for (const row of [0, 1]) {
      assert.notEqual(await pixel(active, row), await pixel(inactive, row),
        `Selected underline must paint both rows distinctly with forced-colors: ${mode}`);
    }
  }
  process.stdout.write(`Settings browser checks passed, including ${toggleRowsChecked} toggle rows across languages, widths, text sizes and pointer modes.\n`);
});
