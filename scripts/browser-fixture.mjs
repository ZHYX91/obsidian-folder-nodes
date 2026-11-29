import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitForFixturePage({ readPortFile, listPages, url, assertRunning, wait = pause, timeoutMs = 45_000 }) {
  const deadline = Date.now() + timeoutMs;
  let lastObservation = "waiting for DevToolsActivePort";
  do {
    assertRunning();
    try {
      const [port, endpoint] = (await readPortFile()).split(/\r?\n/u);
      if (/^[1-9]\d{0,4}$/u.test(port) && Number(port) <= 65535
        && /^\/devtools\/browser\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iu.test(endpoint)) {
        const pages = await listPages(port);
        const page = pages.find((entry) => entry.type === "page" && entry.url === url && entry.webSocketDebuggerUrl);
        if (page) return page;
        lastObservation = "fixture page has not appeared";
      } else {
        lastObservation = "DevToolsActivePort is incomplete";
      }
    } catch (error) {
      lastObservation = String(error.cause ?? error);
    }
    if (Date.now() < deadline) await wait(100);
  } while (Date.now() < deadline);
  assertRunning();
  throw new Error("Chromium did not expose the fixture page before the startup deadline: " + lastObservation);
}

export async function withBrowserFixture({ entry, stylesheet, fixtureStyles = "", ready }, run) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const choices = [process.env.CHROME_BIN, process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, "Google/Chrome/Application/chrome.exe"),
    process.env["PROGRAMFILES(X86)"] && path.join(process.env["PROGRAMFILES(X86)"], "Microsoft/Edge/Application/msedge.exe"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  const browser = choices.find((candidate) => candidate && existsSync(candidate));
  assert.ok(browser, "Install Chromium/Chrome/Edge or set CHROME_BIN to run native input regressions");
  const bundle = await build({ entryPoints: [path.join(root, entry)], bundle: true, write: false,
    platform: "browser", format: "iife", alias: { obsidian: path.join(root, "tests/mocks/obsidian.ts") } });
  const css = readFileSync(path.join(root, stylesheet), "utf8");
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(`<!doctype html><meta charset="utf-8"><style>[hidden]{display:none!important}body{margin:0}${fixtureStyles}${css}</style>
<body><script>
  window.addEventListener("error", (event) => { window.folderNodesFixtureError ??= String(event.error ?? event.message); });
  window.addEventListener("unhandledrejection", (event) => { window.folderNodesFixtureError ??= String(event.reason); });
</script><script>${bundle.outputFiles[0].text}</script>`);
  });
  let profile;
  let child;
  let childClosed;
  let socket;
  let closed = true;
  let launchError;
  let stderr = "";
  const pending = new Map();
  let nextId = 0;
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`Chromium request timed out: ${method}`)); }, 5_000);
      pending.set(id, { resolve, reject, timeout });
      try { socket.send(JSON.stringify({ id, method, params })); }
      catch (error) { clearTimeout(timeout); pending.delete(id); reject(error); }
    });
  }
  async function evaluate(expression) {
    const response = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    assert.equal(response.exceptionDetails, undefined, JSON.stringify(response.exceptionDetails));
    return response.result.value;
  }
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const endpoint = server.address();
    assert.ok(endpoint && typeof endpoint !== "string");
    profile = mkdtempSync(path.join(os.tmpdir(), "folder-nodes-browser-input-"));
    child = spawn(browser, ["--headless", "--window-size=1024,1000", "--disable-gpu", "--no-first-run", "--disable-extensions",
      "--disable-background-networking", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `http://127.0.0.1:${endpoint.port}/`], { windowsHide: true });
    closed = false;
    childClosed = new Promise((resolve) => { child.once("close", () => { closed = true; resolve(); }); });
    child.once("error", (error) => { launchError = error; });
    child.stdout.resume();
    child.stderr.on("data", (chunk) => { stderr = (stderr + String(chunk)).slice(-8_192); });
    const portFile = path.join(profile, "DevToolsActivePort");
    const tab = await waitForFixturePage({
      url: `http://127.0.0.1:${endpoint.port}/`,
      readPortFile: () => readFile(portFile, "utf8"),
      listPages: async (port) => {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2_000) });
        if (!response.ok) throw new Error("Chromium page list returned HTTP " + response.status);
        return response.json();
      },
      assertRunning: () => {
        if (launchError) throw launchError;
        if (closed) throw new Error("Chromium exited before opening the fixture page. " + stderr.trim());
      },
    }).catch((error) => { throw new Error(`Browser startup failed for ${entry}: ${error.message}\n${stderr.trim()}`, { cause: error }); });
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Owned Chromium socket did not open")), 5_000);
      socket.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      socket.addEventListener("error", (event) => { clearTimeout(timeout); reject(event); }, { once: true });
    });
    socket.addEventListener("message", (event) => { const response = JSON.parse(String(event.data)); const request = pending.get(response.id);
      if (!request) return; clearTimeout(request.timeout); pending.delete(response.id);
      if (response.error) request.reject(new Error(JSON.stringify(response.error))); else request.resolve(response.result); });
    socket.addEventListener("close", () => { for (const request of pending.values()) {
      clearTimeout(request.timeout); request.reject(new Error("Owned Chromium connection closed"));
    } pending.clear(); });
    await send("Page.bringToFront");
    const fixtureDeadline = Date.now() + 15_000;
    for (;;) {
      const failure = await evaluate("window.folderNodesFixtureError ?? null");
      assert.equal(failure, null, `Browser fixture startup failed: ${entry}: ${failure}`);
      if (await evaluate(ready)) break;
      assert.ok(Date.now() < fixtureDeadline, `Browser fixture did not finish: ${entry}\n${stderr.trim()}`);
      await pause(50);
    }
    await run({ send, evaluate, pause });
  } finally {
    if (socket?.readyState === WebSocket.OPEN) { try { await send("Browser.close"); } catch { /* process close may win its response */ } }
    socket?.close();
    if (childClosed) await Promise.race([childClosed, pause(3_000)]);
    if (!closed && child) { child.kill(); await Promise.race([childClosed, pause(3_000)]); }
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    if (profile && closed) {
      const absolute = path.resolve(profile);
      try {
        assert.equal(realpathSync.native(absolute), absolute);
        assert.equal(path.dirname(absolute), realpathSync.native(os.tmpdir()));
        assert.ok(path.basename(absolute).startsWith("folder-nodes-browser-input-") && !lstatSync(absolute).isSymbolicLink());
        rmSync(absolute, { recursive: true, force: false });
      } catch (error) {
        process.exitCode = 1; process.stderr.write(`Browser cleanup failed; retained ${absolute}: ${String(error)}\n`);
      }
    } else if (profile) {
      process.exitCode = 1; process.stderr.write(`Chromium did not close; retained profile ${profile}\n`);
    }
  }
}
