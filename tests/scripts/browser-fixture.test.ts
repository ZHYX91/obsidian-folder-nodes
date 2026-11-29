import { describe, expect, it, vi } from "vitest";

// @ts-expect-error The Chromium test fixture is plain ESM.
import { waitForFixturePage } from "../../scripts/browser-fixture.mjs";

const portFile = "43125\n/devtools/browser/12345678-1234-1234-1234-123456789abc";
const url = "http://127.0.0.1:34123/";
const page = { type: "page", url, webSocketDebuggerUrl: "ws://127.0.0.1:43125/devtools/page/fixture" };

describe("Chromium fixture startup", () => {
  it("waits for the complete port file, then for the owned page to be listed", async () => {
    const readPortFile = vi.fn().mockRejectedValueOnce(new Error("ENOENT"))
      .mockResolvedValueOnce("431").mockResolvedValueOnce("43125\n/devtools/browser/123")
      .mockResolvedValue(portFile);
    const listPages = vi.fn().mockRejectedValueOnce(new Error("ECONNREFUSED"))
      .mockResolvedValueOnce([{ ...page, url: "about:blank" }]).mockResolvedValueOnce([page]);
    const wait = vi.fn().mockResolvedValue(undefined);
    await expect(waitForFixturePage({ readPortFile, listPages, url, assertRunning: vi.fn(), wait })).resolves.toBe(page);
    expect(listPages.mock.calls).toEqual([["43125"], ["43125"], ["43125"]]);
    expect(wait).toHaveBeenCalledTimes(5);
  });

  it("reports the last transport error on timeout", async () => {
    const listPages = vi.fn().mockRejectedValue(new TypeError("fetch failed", { cause: new Error("ECONNREFUSED") }));
    await expect(waitForFixturePage({ readPortFile: async () => portFile, listPages, url, assertRunning: vi.fn(), timeoutMs: 0 }))
      .rejects.toThrow(/ECONNREFUSED/u);
  });

  it("reports an exited browser immediately", async () => {
    const readPortFile = vi.fn();
    const assertRunning = () => { throw new Error("Browser exited"); };
    await expect(waitForFixturePage({ readPortFile, listPages: vi.fn(), url, assertRunning })).rejects.toThrow("Browser exited");
    expect(readPortFile).not.toHaveBeenCalled();
  });
});
