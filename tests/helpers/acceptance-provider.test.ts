import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { TFile } from "obsidian";
import { expect, it, vi } from "vitest";

import { FakeObsidian } from "./fake-obsidian";

const thumbnailProviderRoot = "acceptance/fixtures/.obsidian/plugins/folder-nodes-acceptance-provider";
const thumbnailTarget = "Thumbnail Refresh Fixture/Preview.png";
const thumbnailNote = "Thumbnail Refresh Fixture/Thumbnail Refresh Fixture.md";

function thumbnailFixture() {
  const fake = new FakeObsidian();
  fake.addFile("Baseline.md", "Unrelated text\n");
  const vault = fake.app.vault;
  const notices: string[] = [];
  const marker = { kind: "obsidian-plugin-acceptance-vault", schemaVersion: 3, pluginId: "folder-nodes",
    state: "runtime-ready", runtimeReadiness: { expectedPlugins: [{ id: "folder-nodes" }] } };
  const images = new Map(["before", "after"].map(phase => [
    `.obsidian/plugins/folder-nodes-acceptance-provider/thumbnail-${phase}.png`,
    Uint8Array.from(readFileSync(path.join(thumbnailProviderRoot, `thumbnail-${phase}.png`))).buffer,
  ]));
  let mtime = 100;
  const modifyBinary = vi.fn(async (file: TFile, data: ArrayBuffer) => {
    images.set(file.path, data);
    mtime += 1;
  });
  Object.assign(vault, {
    createBinary: async (path: string, data: ArrayBuffer) => {
      images.set(path, data);
      return fake.addFile(path, "");
    },
    readBinary: async (file: TFile) => images.get(file.path),
    modifyBinary,
  });
  Object.assign(vault.adapter, {
    read: async () => JSON.stringify(marker),
    readBinary: async (path: string) => images.get(path),
    stat: async () => ({ type: "file", mtime }),
  });
  const module = { exports: undefined as unknown };
  runInNewContext(readFileSync(path.join(thumbnailProviderRoot, "main.js"), "utf8"), {
    module, crypto: webcrypto,
    require: () => ({ Plugin: class {}, TFile, Notice: class { public constructor(message: string) { notices.push(message); } } }),
  });
  const Provider = module.exports as new () => {
    app: typeof fake.app;
    prepareThumbnailRefresh(): Promise<void>;
    overwriteThumbnailRefresh(): Promise<void>;
  };
  const provider = new Provider();
  provider.app = fake.app;
  return { provider, fake, notices, marker, images, modifyBinary };
}

it("overwrites only the original prepared TFile with a different same-size PNG", async () => {
  const { provider, fake, notices, images, modifyBinary } = thumbnailFixture();
  await provider.prepareThumbnailRefresh();
  const originalFile = fake.requireFile(thumbnailTarget);
  const originalPNG = new Uint8Array(images.get(thumbnailTarget)!);
  const originalNotes = new Map(fake.contents);
  expect(Buffer.from(originalPNG.subarray(0, 8)).toString("hex")).toBe("89504e470d0a1a0a");
  await provider.overwriteThumbnailRefresh();
  const changedPNG = new Uint8Array(images.get(thumbnailTarget)!);
  expect(changedPNG.length).toBe(originalPNG.length);
  expect(createHash("sha256").update(changedPNG).digest("hex"))
    .toBe("be85649cbfcfaa2f44c9b40473daff0e02411bd87476274519945af96ec6d539");
  expect(fake.requireFile(thumbnailTarget)).toBe(originalFile);
  expect(fake.contents).toEqual(originalNotes);
  expect(modifyBinary.mock.calls).toEqual([[originalFile, changedPNG.buffer]]);
  expect(notices.at(-1)).toContain("mtime 100 → 101");
  await expect(provider.overwriteThumbnailRefresh()).rejects.toThrow("identity or bytes changed");
  expect(modifyBinary).toHaveBeenCalledTimes(1);
});

it.each(["note", "bytes", "file"])("refuses a changed prepared thumbnail %s before writing", async change => {
  const { provider, fake, images, modifyBinary } = thumbnailFixture();
  await provider.prepareThumbnailRefresh();
  if (change === "note") fake.contents.set(thumbnailNote, "Different note\n");
  if (change === "bytes") images.set(thumbnailTarget, new ArrayBuffer(8));
  if (change === "file") {
    fake.files.delete(thumbnailTarget);
    fake.addFile(thumbnailTarget, "");
  }
  await expect(provider.overwriteThumbnailRefresh()).rejects.toThrow();
  expect(modifyBinary).not.toHaveBeenCalled();
});

it("requires the isolated Folder Nodes marker before preparing the thumbnail", async () => {
  const { provider, fake, marker, modifyBinary } = thumbnailFixture();
  marker.pluginId = "number-suite";
  await expect(provider.prepareThumbnailRefresh()).rejects.toThrow("isolated Folder Nodes");
  expect(fake.files.has(thumbnailTarget)).toBe(false);
  expect(fake.files.has(thumbnailNote)).toBe(false);
  expect(modifyBinary).not.toHaveBeenCalled();
});

it("prepares the portable-name input only on request without changing baseline notes", async () => {
  const fake = new FakeObsidian();
  fake.addFolder("Existing");
  fake.addFile("Existing/Existing.md", "Existing baseline\n");
  fake.addFile("Loose.md", "Loose baseline\n");
  const baseline = new Map(fake.contents);
  const notices: string[] = [];
  const commands: Array<{ id: string; callback: () => Promise<void> }> = [];
  const module = { exports: undefined as unknown };
  const source = readFileSync(path.resolve("acceptance/fixtures/.obsidian/plugins/folder-nodes-acceptance-provider/main.js"), "utf8");
  runInNewContext(source, {
    module,
    require: (id: string) => {
      if (id !== "obsidian") throw new Error(`Unexpected fixture dependency: ${id}`);
      return {
        Plugin: class { public addCommand(command: typeof commands[number]) { commands.push(command); } },
        Notice: class { public constructor(message: string) { notices.push(message); } },
      };
    },
  });
  const Provider = module.exports as new () => {
    app: typeof fake.app; onload(): void; preparePortableNameFixture(): Promise<void>;
  };
  const provider = new Provider();
  provider.app = fake.app;
  provider.onload();
  expect(fake.contents).toEqual(baseline);
  await commands.find(({ id }) => id === "prepare-portable-name-fixture")!.callback();
  const root = "PortableNameAcceptance";
  const expected = "👩‍👩‍👧‍👦" + "长名称回归".repeat(25) + "\n";
  expect(fake.contents.get(`${root}/Selection.md`)).toBe(expected);
  expect(new TextEncoder().encode(expected.trim()).length).toBeGreaterThan(255);
  expect(fake.contents.get(`${root}/${root}.md`)).toBe("# Portable name acceptance\n");
  expect(new Map([...fake.contents].filter(([file]) => !file.startsWith(`${root}/`)))).toEqual(baseline);
  expect(fake.opened).toEqual([`${root}/Selection.md`]);
  expect(notices.at(-1)).toContain("no verdict is assigned");
  fake.contents.set(`${root}/Selection.md`, "Foreign edit\n");
  const before = new Map(fake.contents); const count = fake.files.size;
  await expect(provider.preparePortableNameFixture()).rejects.toThrow("already exists");
  expect(fake.contents).toEqual(before); expect(fake.files.size).toBe(count);
  fake.files.delete("Loose.md");
  await expect(provider.preparePortableNameFixture()).rejects.toThrow("disposable acceptance fixture");
  expect(fake.contents).toEqual(before); expect(fake.files.size).toBe(count - 1);
});

it("prepares every merge case without canonical-note or reference-file collisions", async () => {
  const fake = new FakeObsidian();
  const notices: string[] = [];
  const module = { exports: undefined as unknown };
  const source = readFileSync(path.resolve("acceptance/fixtures/.obsidian/plugins/folder-nodes-acceptance-provider/main.js"), "utf8");
  runInNewContext(source, {
    module,
    require: (id: string) => {
      if (id !== "obsidian") throw new Error(`Unexpected fixture dependency: ${id}`);
      return { Plugin: class {}, Notice: class { public constructor(message: string) { notices.push(message); } } };
    },
  });
  const Provider = module.exports as new () => { app: typeof fake.app; prepareMergeSafety(): Promise<void> };
  const provider = new Provider();
  provider.app = fake.app;
  await provider.prepareMergeSafety();

  for (const name of ["Inline", "Definition", "Nested", "Safe", "EditorRace", "UnloadRace"]) {
    const root = `MergeSafety/${name}`;
    expect(fake.contents.get(`${root}/${name}.md`)).toBe(`# ${name}\n`);
    expect(fake.contents.get(`${root}/Reference.md`)).toBe("Original reference.\n");
    expect(fake.contents.get(`${root}/Deep/Reference.md`)).toContain("Different reference");
    expect(fake.requireFile(`${root}/Source/Sub/Child.md`)).toBeDefined();
    expect(fake.requireFile(`${root}/Source/asset.bin`)).toBeDefined();
    expect(fake.contents.get(`${root}/Deep/Target/Target.md`)).toBe("# Target\n");
  }
  expect(fake.contents.get("MergeSafety/Definition/Source/Source.md")).toBe("[ref]\n\n[ref]:\n  ../Reference.md\n");
  expect(notices.at(-1)).toContain("MergeSafety ready");
});

it("prepares contextual WikiLink, rank batch and content ownership cases without collisions", async () => {
  const fake = new FakeObsidian();
  const notices: string[] = [];
  const module = { exports: undefined as unknown };
  const source = readFileSync(path.resolve("acceptance/fixtures/.obsidian/plugins/folder-nodes-acceptance-provider/main.js"), "utf8");
  runInNewContext(source, {
    module,
    require: (id: string) => {
      if (id !== "obsidian") throw new Error(`Unexpected fixture dependency: ${id}`);
      return { Plugin: class {}, Notice: class { public constructor(message: string) { notices.push(message); } } };
    },
  });
  const Provider = module.exports as new () => { app: typeof fake.app; prepareOwnershipSafety(): Promise<void> };
  const provider = new Provider();
  provider.app = fake.app;
  await provider.prepareOwnershipSafety();
  expect(fake.contents.get("OwnershipSafety/WikiBody/Source/Source.md")).toContain("[[Reference#Heading|Alias]]");
  expect(fake.frontmatters.get("OwnershipSafety/WikiText/Source/Source.md")?.related).toBe("[[Reference#Heading|Alias]]");
  expect(fake.frontmatters.get("OwnershipSafety/WikiList/Source/Source.md")?.related).toEqual(["[[Reference#Heading|Alias]]"]);
  expect(fake.contents.get("OwnershipSafety/WikiChild/Source/child.md")).toContain("[[Reference#Heading|Alias]]");
  expect(fake.contents.get("OwnershipSafety/WikiSafe/Source/Source.md")).toContain("[[OwnershipSafety/WikiSafe/Reference#Heading|Alias]]");
  expect(fake.contents.get("OwnershipSafety/WikiSafe/Reference.md")).toContain("# Heading\nOriginal reference. ^block");
  expect(fake.requireFile("OwnershipSafety/WikiMoving/Source/Moving.md")).toBeDefined();
  expect(fake.requireFile("OwnershipSafety/WikiCompetitor/Source/Reference.md")).toBeDefined();
  expect(fake.frontmatters.get("OwnershipSafety/Ranks/Source/First/First.md")?.["folder-nodes"]).toEqual(["rank=4096"]);
  expect(fake.frontmatters.get("OwnershipSafety/Ranks/Source/Second/Second.md")?.["folder-nodes"]).toEqual(["rank=8192"]);
  expect(fake.frontmatters.get("OwnershipSafety/Ranks/Target/Existing/Existing.md")?.["folder-nodes"]).toEqual(["rank=1024"]);
  expect(fake.frontmatters.get("OwnershipSafety/Ranks/Prior/Prior.md")?.["folder-nodes"]).toEqual(["rank=1"]);
  expect(fake.requireFile("OwnershipSafety/Drag/document.txt")).toBeDefined();
  expect(fake.requireFile("OwnershipSafety/Drag/clip.mp4")).toBeDefined();
  expect(notices.at(-1)).toContain("Preparation assigns no verdict");
  const count = fake.files.size;
  await provider.prepareOwnershipSafety();
  expect(fake.files.size).toBe(count);
  expect(notices.at(-1)).toContain("fresh disposable Vault");
});

it("injects content replacement after the product source dragstart listener", async () => {
  const fake = new FakeObsidian();
  const cleanups: Array<() => void> = [];
  const module = { exports: undefined as unknown };
  const source = readFileSync(path.resolve("acceptance/fixtures/.obsidian/plugins/folder-nodes-acceptance-provider/main.js"), "utf8");
  runInNewContext(source, {
    module, document,
    require: (id: string) => {
      if (id !== "obsidian") throw new Error(`Unexpected fixture dependency: ${id}`);
      return { Plugin: class { public register(cleanup: () => void) { cleanups.push(cleanup); } }, Notice: class {} };
    },
  });
  const Provider = module.exports as new () => {
    app: typeof fake.app; prepareOwnershipSafety(): Promise<void>; armContentReplacement(kind: string): void;
    ownershipObservations: Array<{ status: string; originalObjectPreserved: boolean }>;
  };
  const provider = new Provider();
  provider.app = fake.app;
  await provider.prepareOwnershipSafety();
  const file = fake.requireFile("OwnershipSafety/Drag/document.txt");
  const button = document.createElement("button");
  button.dataset.folderNodesFocusKey = `file:${file.path}`;
  document.body.append(button);
  let productPath = "";
  button.addEventListener("dragstart", () => { productPath = file.path; });
  try {
    provider.armContentReplacement("source");
    button.dispatchEvent(new Event("dragstart", { bubbles: true }));
    expect(productPath).toBe("OwnershipSafety/Drag/document.txt");
    await vi.waitFor(() => expect(provider.ownershipObservations[0]?.status).toBe("replaced"));
    expect(provider.ownershipObservations[0]?.originalObjectPreserved).toBe(true);
    expect(fake.requireFile("OwnershipSafety/Drag/document.txt.original")).toBe(file);
    expect(fake.requireFile("OwnershipSafety/Drag/document.txt")).not.toBe(file);
  } finally { for (const cleanup of cleanups) cleanup(); button.remove(); }
});
