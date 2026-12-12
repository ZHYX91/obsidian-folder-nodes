import { describe, expect, it, vi } from "vitest";
import { parseYaml, type TFile } from "obsidian";

import { NodeService } from "../../src/adapters/node-service";
import { DEFAULT_SETTINGS } from "../../src/shared/settings";
import { FakeObsidian } from "../helpers/fake-obsidian";
import { expectFrontmatterPropertyChanges, parseFrontmatterDocument } from "../helpers/frontmatter-oracle";

function service(fake: FakeObsidian): NodeService {
  const settings = structuredClone(DEFAULT_SETTINGS);
  return new NodeService(fake.app, () => settings);
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function markdownEditorLeaf(file: ReturnType<FakeObsidian["requireFile"]>, initial: string) {
  let value = initial;
  const editor = {
    getValue: vi.fn(() => value),
    offsetToPos: vi.fn((offset: number) => ({ line: 0, ch: offset })),
    transaction: vi.fn((transaction: { changes: Array<{ text: string }> }) => {
      value = transaction.changes[0]?.text ?? value;
    }),
  };
  const requestSave = vi.fn();
  return {
    leaf: { view: { editor, file, requestSave } },
    requestSave,
    setValue(next: string) { value = next; },
    value: () => value,
  };
}

describe("NodeService structural safety", () => {
  it("leaves the original note alone after a native folder rename when automatic writes are blocked", async () => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Projects");
    const note = fake.addFile("Projects/Projects.md", "Original content");
    const nodes = new NodeService(fake.app, () => DEFAULT_SETTINGS, () => false, () => false);
    await fake.app.fileManager.renameFile(folder, "Research");
    await nodes.reconcileRenamed(folder, "Projects");
    expect(fake.requireFile("Research/Projects.md")).toBe(note);
    expect(fake.contents.get(note.path)).toBe("Original content");
    expect(fake.files.has("Research/Research.md")).toBe(false);
    await expect(nodes.createNodePath("Missing/Link")).rejects.toThrow("settings are read-only");
    expect(fake.files.has("Missing")).toBe(false);
  });

  it("scans unrelated split notes with matching buffers and migrates a separate canonical note", async () => {
    const fake = new FakeObsidian();
    fake.addFolder("A");
    const plain = fake.addFile("plain.md", "ordinary body");
    const legacy = fake.addFile("A/A.md", "---\nfolderNodeHidden: true\n---\nnode body");
    const leaves = [markdownEditorLeaf(plain, "ordinary body"), markdownEditorLeaf(plain, "ordinary body")];
    fake.app.workspace.getLeavesOfType = () => leaves.map(({ leaf }) => leaf) as never;
    const nodes = service(fake);

    const preview = await nodes.scanPropertiesAsync();
    expect(preview.conflicts).toEqual([]);
    expect(preview.changes.map(({ path }) => path)).toEqual([legacy.path]);
    await nodes.migrateProperties(preview);
    expect(fake.contents.get(legacy.path)).toContain("hidden=true");
    expect(fake.contents.get(plain.path)).toBe("ordinary body");
  });

  it("reports divergent split buffers by path while continuing to scan other notes", async () => {
    const fake = new FakeObsidian();
    fake.addFolder("A");
    const plain = fake.addFile("plain.md", "ordinary body");
    const legacy = fake.addFile("A/A.md", "---\nfolderNodeHidden: true\n---\nnode body");
    const leaves = [markdownEditorLeaf(plain, "first unsaved body"), markdownEditorLeaf(plain, "second unsaved body")];
    fake.app.workspace.getLeavesOfType = () => leaves.map(({ leaf }) => leaf) as never;
    const nodes = service(fake);

    const preview = await nodes.scanPropertiesAsync();
    expect(preview.conflicts).toEqual([expect.objectContaining({ path: plain.path })]);
    expect(preview.changes.map(({ path }) => path)).toEqual([legacy.path]);
    await expect(nodes.migrateProperties(preview)).rejects.toThrow("blocking conflicts");
    expect(fake.contents.get(legacy.path)).toContain("folderNodeHidden");
  });

  it("continues to refuse structural writes to matching split editors", async () => {
    const fake = new FakeObsidian();
    fake.addFolder("A");
    const source = "---\nfolderNodeHidden: true\n---\nnode body";
    const note = fake.addFile("A/A.md", source);
    const leaves = [markdownEditorLeaf(note, source), markdownEditorLeaf(note, source)];
    fake.app.workspace.getLeavesOfType = () => leaves.map(({ leaf }) => leaf) as never;
    const nodes = service(fake);

    const preview = await nodes.scanPropertiesAsync();
    expect(preview.changes.map(({ path }) => path)).toEqual([note.path]);
    await expect(nodes.migrateProperties(preview)).rejects.toThrow();
    expect(leaves.map(({ value }) => value())).toEqual([source, source]);
    expect(fake.contents.get(note.path)).toBe(source);
  });

  it.each(['related: "[[A/A]]"', 'related: ["[[A#Heading|Alias]]"]', 'related: "\\u005B\\u005BA/A\\u005D\\u005D"'])(
    "rejects a transferred property link before any merge mutation: %s", async (property) => {
      for (const inChild of [false, true]) {
        const fake = new FakeObsidian();
        const source = fake.addFolder("A");
        const contents = `---\n${property}\n---\nsource`;
        const sourceNote = fake.addFile("A/A.md", inChild ? "source" : contents);
        fake.addFile("A/child.md", inChild ? contents : "child");
        const target = fake.addFolder("B");
        fake.addFile("B/B.md", "target");
        fake.app.metadataCache.getFirstLinkpathDest = () => sourceNote;
        const snapshots = new Map(fake.contents);
        const process = vi.spyOn(fake.app.vault, "process");
        await expect(service(fake).mergeNode(source, target)).rejects.toThrow(`removed Node Note: A/${inChild ? "child" : "A"}.md property related`);
        expect(fake.contents).toEqual(snapshots);
        expect(fake.renames).toEqual([]);
        expect(fake.trashed).toEqual([]);
        expect(process).not.toHaveBeenCalled();
      }
    },
  );

  it.each(["[[A/A]]", "![[A/A.md#Heading|Alias]]", "[[A#^block]]", "| [[A/A\\|Alias]] |", "\\![[A/A]]", "- Example\n\n  ~~~\n  literal\n- Actual link\n  [[A/A]]"])(
    "rejects a source WikiLink before any merge mutation: %s", async (link) => {
      for (const inChild of [false, true]) {
        const fake = new FakeObsidian();
        const source = fake.addFolder("A");
        const sourceNote = fake.addFile("A/A.md", inChild ? "source" : link);
        fake.addFolder("Deep");
        const target = fake.addFolder("Deep/B");
        fake.addFile("Deep/B/B.md", "target");
        if (inChild) fake.addFile("A/child.md", link);
        fake.app.metadataCache.getFirstLinkpathDest = () => sourceNote;
        const snapshots = new Map(fake.contents);
        const process = vi.spyOn(fake.app.vault, "process");
        await expect(service(fake).mergeNode(source, target)).rejects.toThrow("WikiLink to the removed Node Note");
        expect(fake.contents).toEqual(snapshots);
        expect(fake.renames).toEqual([]);
        expect(fake.trashed).toEqual([]);
        expect(process).not.toHaveBeenCalled();
      }
    },
  );


  it.each(["  > ", "    > ", "  >  "])("preserves a literal definition in a quoted list paragraph: %j", async (prefix) => {
    const text = "- > Text\n" + prefix + "[ref]: ../Reference.md\n\n[open][ref]";
    const fake = new FakeObsidian();
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", text);
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target");
    await service(fake).mergeNode(source, target);
    expect(fake.trashed).toEqual(["Source"]);
    expect(fake.contents.get("Target/Target.md")).toContain(text);
  });

  it.each(["- > Text\n  >\n  > [ref]:", "- > Text\n  > > [ref]:", "- > Text\n- > [ref]:"])(
    "still refuses a real definition in the same nested containers: %j", async (definition) => {
      const fake = new FakeObsidian();
      const source = fake.addFolder("Source");
      fake.addFile("Source/Source.md", definition + " ../Reference.md\n\n[open][ref]");
      const target = fake.addFolder("Target");
      fake.addFile("Target/Target.md", "target");
      await expect(service(fake).mergeNode(source, target)).rejects.toThrow("relative reference definition");
      expect(fake.contents.get("Target/Target.md")).toBe("target");
      expect(fake.trashed).toEqual([]);
    },
  );

  it.each([
    ['<span title="<code>">example</span>', "[k]: local.md\n\n[go][k]"],
    ['<span title="%%">example</span>', "[k]: local.md\n\n![photo][k]"],
    ['<span title="<pre>">example</span>', "[go](local.md)"],
    ['<span title="<!--">example</span>', "[go](local.md)"],
    ["`a\n%%\nb`", "[k]: local.md\n\n[go][k]"],
    ["> `a\n> %%\n> b`", "[go](local.md)"],
  ])("preserves link semantics after literal delimiters in %j", async (prefix, link) => {
    for (const external of [false, true]) {
      const fake = new FakeObsidian();
      const source = fake.addFolder("Source");
      const target = fake.addFolder("Target");
      const sourceText = prefix + "\n\n" + (external ? link.replace("local.md", "https://example.com") : link);
      fake.addFile("Source/Source.md", sourceText);
      fake.addFile("Target/Target.md", "target");
      fake.addFolder("Elsewhere");
      const original = fake.addFile("Elsewhere/Original.md", "original");
      const other = fake.addFile("Elsewhere/Other.md", "different");
      fake.app.metadataCache.getFirstLinkpathDest = (_link, from) => from.startsWith("Source/") ? original : other;
      const before = new Map(fake.contents);
      const result = service(fake).mergeNode(source, target);
      if (external) {
        await result;
        expect(fake.contents.get("Target/Target.md")).toContain(sourceText);
      } else {
        await expect(result).rejects.toThrow(/reference definition|Markdown link target/u);
        expect(fake.contents).toEqual(before);
        expect(fake.renames).toEqual([]);
        expect(fake.trashed).toEqual([]);
      }
    }
  });

  it.each(["1.\n[ref]:", "-\n    [ref]:", "1)\n    [ref]:"])("checks definitions after empty list items: %s", async (definition) => {
    const fake = new FakeObsidian();
    const source = fake.addFolder("Source");
    const sourceText = definition + " ../Reference.md\n\n[open][ref]";
    fake.addFile("Source/Source.md", sourceText);
    fake.addFile("Reference.md", "original");
    fake.addFolder("Deep");
    fake.addFile("Deep/Reference.md", "different");
    const target = fake.addFolder("Deep/B");
    fake.addFile("Deep/B/B.md", "target");
    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("relative reference definition");
    expect(fake.trashed).toEqual([]);
    expect(fake.contents.get("Deep/B/B.md")).toBe("target");
  });

  it.each([
    ["[Guide]: https://other.example", false],
    ["[Guide]: https://source.example", true],
    ["[Other]: https://other.example", true],
    ["~~~\n[Guide]: https://other.example\n~~~", true],
    ["> [GuIdE]: https://other.example", false],
  ])("compares effective source and target reference definitions: %s", async (targetText, safe) => {
    const fake = new FakeObsidian();
    const source = fake.addFolder("Source");
    const sourceText = "[open][guide]\n\n[guide]: <https://source.example>";
    fake.addFile("Source/Source.md", sourceText);
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", targetText);
    const merged = service(fake).mergeNode(source, target);
    if (safe) {
      await merged;
      expect(fake.contents.get("Target/Target.md")).toContain(sourceText);
    } else {
      await expect(merged).rejects.toThrow("reference definition");
      expect(fake.contents.get("Target/Target.md")).toBe(targetText);
      expect(fake.contents.get("Source/Source.md")).toBe(sourceText);
      expect(fake.renames).toEqual([]);
      expect(fake.trashed).toEqual([]);
    }
  });

  it("merges safe WikiLinks while ignoring examples in code and comments", async () => {
    const fake = new FakeObsidian();
    const source = fake.addFolder("A");
    fake.addFile("A/A.md", '---\nrelated: ["[[Other]]"]\nfolder-nodes: ["future=[[A/A]]"]\n---\n[[Other]]\n`[[A/A]]`\n<!-- ![[A/A#Heading]] -->\n~~~\n[[A/A]]\n~~~');
    const other = fake.addFile("Other.md", "other");
    const target = fake.addFolder("B");
    const targetNote = fake.addFile("B/B.md", "target");
    fake.app.metadataCache.getFirstLinkpathDest = () => other;
    await service(fake).mergeNode(source, target);
    expect(fake.trashed).toEqual(["A"]);
    expect(fake.contents.get(targetNote.path)).toContain("[[Other]]");
    expect(fake.frontmatters.get(targetNote.path)?.related).toEqual(["[[Other]]"]);
    expect(fake.frontmatters.get(targetNote.path)).not.toHaveProperty("folder-nodes");
  });
  it("rejects a queued metadata callback after disposal", async () => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("A");
    const note = fake.addFile("A/A.md", "body");
    const nodes = service(fake);
    const process = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = async (file, update) => {
      nodes.dispose();
      return process(file, update);
    };
    await expect(nodes.setNodeHidden(folder, true)).rejects.toThrow("service unloaded");
    expect(fake.contents.get(note.path)).toBe("body");
  });

  it.each(["note", "folder"])("does not dispatch native %s reconciliation after disposal during preflight", async (mode) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    const note = fake.addFile("A/A.md", "body");
    const nodes = service(fake);
    if (mode === "note") await fake.rename(note, "A/B.md");
    else await fake.rename(folder, "B");
    fake.app.vault.adapter.exists = async () => { nodes.dispose(); return false; };
    const count = fake.renames.length;
    await expect(nodes.reconcileRenamed(mode === "note" ? note : folder, mode === "note" ? "A/A.md" : "A"))
      .rejects.toThrow("service unloaded");
    expect(fake.renames).toHaveLength(count);
  });

  it("rejects a replacement note during native folder reconciliation preflight", async () => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("A");
    const note = fake.addFile("A/A.md", "body");
    const nodes = service(fake);
    await fake.rename(folder, "B");
    fake.app.vault.adapter.exists = async () => {
      fake.remove(note.path);
      fake.addFile(note.path, "replacement");
      return false;
    };
    const count = fake.renames.length;
    await expect(nodes.reconcileRenamed(folder, "A")).rejects.toThrow("identity changed");
    expect(fake.renames).toHaveLength(count);
    expect(fake.contents.get("B/A.md")).toBe("replacement");
  });

  it.each(["unchanged", "edited", "replaced"])("settles an accepted migration write before compensation after unload: %s", async (change) => {
    const fake = new FakeObsidian();
    const source = "---\nfolderNodeHidden: true\n---\nBody\n";
    fake.addFolder("A");
    fake.addFolder("B");
    fake.addFile("A/A.md", source);
    fake.addFile("B/B.md", source);
    const nodes = service(fake);
    const preview = await nodes.scanPropertiesAsync();
    const process = fake.app.vault.process.bind(fake.app.vault);
    const published: string[] = [];
    fake.app.vault.process = async (file, update) => {
      const result = await process(file, update);
      published.push(result);
      if (published.length === 1) {
        nodes.dispose();
        if (change === "edited") await fake.app.vault.modify(file, "external edit");
        if (change === "replaced") { fake.remove(file.path); fake.addFile(file.path, "replacement"); }
      }
      return result;
    };
    await expect(nodes.migrateProperties(preview)).rejects.toThrow();
    expect(published[0]).toContain("hidden=true");
    expect(fake.contents.get("B/B.md")).toBe(source);
    expect(fake.contents.get("A/A.md")).toBe(change === "unchanged" ? source : change === "edited" ? "external edit" : "replacement");
    expect(published).toHaveLength(change === "unchanged" ? 2 : 1);
  });

  it.each([
    String.raw`"folder\x2dnodes"`,
    String.raw`"folder\u002dnodes"`,
    String.raw`"\U00000066older-nodes"`,
  ])("refuses hidden writes through an escaped canonical key %s", async (rawKey) => {
    for (const hidden of [true, false]) {
      const fake = new FakeObsidian();
      const source = `---\n${rawKey}: [rank=1, hidden=true, future=value]\naliases: [Example]\n---\nBody\n`;
      const folder = fake.addFolder("Alpha");
      const note = fake.addFile("Alpha/Alpha.md", source);
      const original = parseFrontmatterDocument(source);
      expect(original.data).toMatchObject({ "folder-nodes": ["rank=1", "hidden=true", "future=value"] });
      await expect(service(fake).setNodeHidden(folder, hidden)).rejects.toThrow("Quoted Folder Nodes property keys");
      expect(fake.contents.get(note.path)).toBe(source);
      expect(parseFrontmatterDocument(fake.contents.get(note.path) ?? "")).toEqual(original);
    }
  });

  it("refuses an escaped canonical key in an open editor without requesting save", async () => {
    const fake = new FakeObsidian();
    const source = '---\n"folder\\u002dnodes": [rank=1, future=value]\n---\nUnsaved body\n';
    const folder = fake.addFolder("Alpha");
    const note = fake.addFile("Alpha/Alpha.md", source);
    const open = markdownEditorLeaf(note, source);
    vi.spyOn(fake.app.workspace, "getLeavesOfType").mockReturnValue([open.leaf] as never);
    expect(parseFrontmatterDocument(source).data).toMatchObject({ "folder-nodes": ["rank=1", "future=value"] });
    await expect(service(fake).setNodeHidden(folder, true)).rejects.toThrow("Quoted Folder Nodes property keys");
    expect(open.leaf.view.editor.transaction).not.toHaveBeenCalled();
    expect(open.requestSave).not.toHaveBeenCalled();
    expect(open.value()).toBe(source);
    expect(fake.contents.get(note.path)).toBe(source);
  });

  it("preserves an unknown token's meaning through a real hidden-property write", async () => {
    const fake = new FakeObsidian();
    const source = "---\naliases: [Example]\nfolder-nodes:\n  - future=Bob's # a comment\n---\nBody\n";
    const folder = fake.addFolder("Alpha");
    const note = fake.addFile("Alpha/Alpha.md", source);
    await service(fake).setNodeHidden(folder, true);
    expectFrontmatterPropertyChanges(source, fake.contents.get(note.path) ?? "", {
      "folder-nodes": ["hidden=true", "future=Bob's"],
    });
  });

  it.each([
    ["Alpha", "alpha.md", "Bravo"],
    ["Alpha", "Alpha.MD", "Bravo"],
    ["Café", "Cafe\u0301.md", "Bravo"],
    ["Alpha", "alpha.md", "alpha"],
    ["Cafe\u0301", "Café.md", "Café"],
  ])("renames the recognized canonical note %s/%s as %s", async (folderName, fileName, name) => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder(folderName);
    const note = fake.addFile(`${folderName}/${fileName}`, "Canonical content");
    const attachment = fake.addFile(`${folderName}/reference.pdf`, "Attachment");
    const nodes = service(fake);
    expect(nodes.getCanonicalFile(folder.path)).toBe(note);

    expect(await nodes.renameNode(folder, name)).toBe(folder);
    expect(fake.requireFile(`${name}/${name}.md`)).toBe(note);
    expect(fake.contents.get(note.path)).toBe("Canonical content");
    expect(fake.requireFile(`${name}/reference.pdf`)).toBe(attachment);
    expect(fake.files.has(folderName)).toBe(false);
  });

  it("restores the original canonical-note spelling when the second rename fails", async () => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Alpha");
    const note = fake.addFile("Alpha/Alpha.MD", "Canonical content");
    vi.spyOn(fake.app.fileManager, "renameFile").mockImplementation(async (entry, path) => {
      if (entry === note && path === "Bravo/Bravo.md") throw new Error("Disk unavailable");
      await fake.rename(entry, path);
    });
    await expect(service(fake).renameNode(folder, "Bravo")).rejects.toThrow("Disk unavailable");
    expect(folder.path).toBe("Alpha");
    expect(fake.requireFile("Alpha/Alpha.MD")).toBe(note);
    expect(fake.contents.get(note.path)).toBe("Canonical content");
    expect(fake.files.has("Bravo")).toBe(false);
  });

  it("uses only exact true hidden markers, inherits them, and lets unmanaged override visibility", () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Parent");
    fake.addFile("Parent/Parent.md", "", { folderNodeHidden: true });
    fake.addFolder("Parent/Child");
    fake.addFile("Parent/Child/Child.md", "", { folderNodeHidden: "true" });
    fake.addFolder("StringValue");
    fake.addFile("StringValue/StringValue.md", "", { folderNodeHidden: "true" });
    const settings = structuredClone(DEFAULT_SETTINGS);
    const nodes = new NodeService(fake.app, () => settings);

    expect(nodes.hiddenState("Parent")).toMatchObject({ explicit: true, sourcePath: "Parent", unmanaged: false });
    expect(nodes.hiddenState("Parent/Child")).toMatchObject({ explicit: false, sourcePath: "Parent" });
    expect(nodes.hiddenState("StringValue").sourcePath).toBeNull();
    expect(nodes.isNodeVisible("Parent/Child")).toBe(false);
    settings.hiddenNodesEnabled = false;
    expect(nodes.isNodeVisible("Parent/Child")).toBe(true);
    settings.hiddenNodesEnabled = true;
    settings.ignoredFolders.push("Parent/Child");
    expect(nodes.hiddenState("Parent/Child").unmanaged).toBe(true);
    expect(nodes.isNodeVisible("Parent/Child")).toBe(true);
  });

  it("writes and removes the hidden marker only on complete managed non-root nodes", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    fake.addFile("A/A.md", "Body");
    const nodes = service(fake);

    await nodes.setNodeHidden(folder, true);
    expect(fake.frontmatters.get("A/A.md")?.["folder-nodes"]).toEqual(["hidden=true"]);
    await nodes.setNodeHidden(folder, false);
    expect(fake.frontmatters.get("A/A.md")).not.toHaveProperty("folder-nodes");
    await expect(nodes.setNodeHidden(fake.root, true)).rejects.toThrow("Root Node");
    const incomplete = fake.addFolder("Incomplete");
    await expect(nodes.setNodeHidden(incomplete, true)).rejects.toThrow("Missing canonical");
  });

  it("previews and explicitly migrates legacy properties without touching unrelated YAML", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("A");
    fake.addFile(
      "A/A.md",
      "---\n# keep\naliases: [A]\nfolder-nodes:\n  - future=yes\nfolderNodeChildrenSort: manual\nfolderNodeSiblingRank: 1024\nfolderNodeHidden: true\n---\nBody\n",
      {
        aliases: ["A"],
        "folder-nodes": ["future=yes"],
        folderNodeChildrenSort: "manual",
        folderNodeSiblingRank: 1024,
        folderNodeHidden: true,
      },
    );
    fake.addFile("Leaf.md", "---\nfolderNodeHidden: true\n---\nLeaf\n", { folderNodeHidden: true });
    const nodes = service(fake);

    const preview = await nodes.scanPropertiesAsync();
    expect(preview).toMatchObject({ scannedNotes: 3, canonicalPropertyNotes: 1, legacyPropertyNotes: 2 });
    expect(preview.changes.map(({ path }) => path)).toEqual(["A/A.md"]);
    expect(preview.nonCanonical.map(({ path }) => path)).toEqual(["Leaf.md"]);

    await nodes.migrateProperties(preview);
    expect(fake.contents.get("A/A.md")).toBe(
      "---\n# keep\naliases: [A]\nfolder-nodes:\n  - order=manual\n  - rank=1024\n  - hidden=true\n  - future=yes\n---\nBody\n",
    );
    expect(fake.contents.get("Leaf.md")).toContain("folderNodeHidden: true");
    expect((await nodes.scanPropertiesAsync()).changes).toEqual([]);
  });

  it("fails closed when property migration has conflicts or its preview becomes stale", async () => {
    const conflict = new FakeObsidian();
    conflict.addFile("Vault.md");
    conflict.addFolder("A");
    conflict.addFile(
      "A/A.md",
      "---\nfolder-nodes: [hidden=true]\nfolderNodeHidden: false\n---\nBody",
      { "folder-nodes": ["hidden=true"], folderNodeHidden: false },
    );
    const conflictNodes = service(conflict);
    const blocked = await conflictNodes.scanPropertiesAsync();
    expect(blocked.conflicts).toHaveLength(1);
    await expect(conflictNodes.migrateProperties(blocked)).rejects.toThrow("blocking conflicts");
    expect(conflict.contents.get("A/A.md")).toContain("folderNodeHidden: false");

    const stale = new FakeObsidian();
    stale.addFile("Vault.md");
    stale.addFolder("A");
    stale.addFile("A/A.md", "---\nfolderNodeHidden: true\n---\nBody", { folderNodeHidden: true });
    const staleNodes = service(stale);
    const preview = await staleNodes.scanPropertiesAsync();
    stale.contents.set("A/A.md", "---\nfolderNodeHidden: true\n---\nExternally changed");
    await expect(staleNodes.migrateProperties(preview)).rejects.toThrow("Vault changed after preview");
    expect(stale.contents.get("A/A.md")).toContain("folderNodeHidden: true");
  });
  it("uses natural order when stale sibling ranks exist under a natural parent", () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("B");
    fake.addFile("B/B.md", "", { folderNodeSiblingRank: 1 });
    fake.addFolder("A");
    fake.addFile("A/A.md", "", { folderNodeSiblingRank: 2048 });
    const nodes = service(fake);

    expect(nodes.children("").map(({ childPath }) => childPath)).toEqual(["A", "B"]);
    fake.frontmatters.set("Vault.md", { folderNodeChildrenSort: "manual" });
    expect(nodes.children("").map(({ childPath }) => childPath)).toEqual(["B", "A"]);
  });

  it("renames a complete node only through FileManager and preserves the invariant", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("A");
    fake.addFile("A/A.md");

    const renamed = await service(fake).renameNode(source, "B");

    expect(renamed.path).toBe("B");
    expect(fake.requireFile("B/B.md").path).toBe("B/B.md");
    expect(fake.renames).toEqual([{ from: "A", to: "B" }, { from: "B/A.md", to: "B/B.md" }]);
  });

  it("renames an incomplete folder-side node without inventing a Node Note", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("A");

    const renamed = await service(fake).renameNode(source, "B");

    expect(renamed.path).toBe("B");
    expect(fake.files.has("B/B.md")).toBe(false);
    expect(fake.renames).toEqual([{ from: "A", to: "B" }]);
  });

  it("revalidates mutable participants after asynchronous destination preflights", async () => {
    {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      const folder = fake.addFolder("A");
      fake.addFile("A/A.md");
      const nodes = service(fake);
      const entered = deferred();
      const release = deferred();
      fake.app.vault.adapter.exists = async (path: string) => {
        if (path === "B") {
          entered.resolve();
          await release.promise;
        }
        return fake.files.has(path);
      };

      const pending = nodes.renameNode(folder, "B");
      await entered.promise;
      await fake.rename(folder, "External");
      release.resolve();

      await expect(pending).rejects.toThrow("identity changed");
      expect(folder.path).toBe("External");
      expect(fake.files.has("B")).toBe(false);
    }

    {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      fake.addFolder("Parent");
      fake.addFile("Parent/Parent.md");
      fake.addFolder("Elsewhere");
      const child = fake.addFolder("Child");
      fake.addFile("Child/Child.md");
      const nodes = service(fake);
      const entered = deferred();
      const release = deferred();
      fake.app.vault.adapter.exists = async (path: string) => {
        if (path === "Parent/Child") {
          entered.resolve();
          await release.promise;
        }
        return fake.files.has(path);
      };

      const pending = nodes.moveNode(child, "Parent");
      await entered.promise;
      await fake.rename(child, "Elsewhere/Child");
      release.resolve();

      await expect(pending).rejects.toThrow("identity changed");
      expect(child.path).toBe("Elsewhere/Child");
      expect(fake.files.has("Parent/Child")).toBe(false);
    }

    {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      fake.addFolder("Elsewhere");
      const file = fake.addFile("Document.pdf", "body");
      const nodes = service(fake);
      const entered = deferred();
      const release = deferred();
      fake.app.vault.adapter.exists = async (path: string) => {
        if (path === "Renamed.pdf") {
          entered.resolve();
          await release.promise;
        }
        return fake.files.has(path);
      };

      const pending = nodes.renameFile(file, "Renamed.pdf");
      await entered.promise;
      await fake.rename(file, "Elsewhere/Document.pdf");
      release.resolve();

      await expect(pending).rejects.toThrow("identity changed");
      expect(file.path).toBe("Elsewhere/Document.pdf");
      expect(fake.files.has("Renamed.pdf")).toBe(false);
    }

    {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      const target = fake.addFolder("Parent");
      fake.addFile("Parent/Parent.md");
      const child = fake.addFolder("Child");
      fake.addFile("Child/Child.md");
      const nodes = service(fake);
      const entered = deferred();
      const release = deferred();
      fake.app.vault.adapter.exists = async (path: string) => {
        if (path === "Parent/Child") {
          entered.resolve();
          await release.promise;
        }
        return fake.files.has(path);
      };

      const pending = nodes.moveNode(child, "Parent");
      await entered.promise;
      await fake.rename(target, "MovedParent");
      release.resolve();

      await expect(pending).rejects.toThrow("identity changed");
      expect(child.path).toBe("Child");
      expect(fake.files.has("Parent/Child")).toBe(false);
    }

    {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      const target = fake.addFolder("Target");
      const file = fake.addFile("Document.pdf", "body");
      const nodes = service(fake);
      const entered = deferred();
      const release = deferred();
      fake.app.vault.adapter.exists = async (path: string) => {
        if (path === "Target/Document.pdf") {
          entered.resolve();
          await release.promise;
        }
        return fake.files.has(path);
      };

      const pending = nodes.moveFile(file, "Target");
      await entered.promise;
      await fake.rename(target, "MovedTarget");
      release.resolve();

      await expect(pending).rejects.toThrow("identity changed");
      expect(file.path).toBe("Document.pdf");
      expect(fake.files.has("Target/Document.pdf")).toBe(false);
    }

    {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      fake.addFolder("Parent");
      fake.addFile("Parent/Parent.md");
      const child = fake.addFolder("Child");
      const note = fake.addFile("Child/Child.md");
      const nodes = service(fake);
      const entered = deferred();
      const release = deferred();
      fake.app.vault.adapter.exists = async (path: string) => {
        if (path === "Parent/Child") {
          entered.resolve();
          await release.promise;
        }
        return fake.files.has(path);
      };

      const pending = nodes.moveNode(child, "Parent");
      await entered.promise;
      fake.remove(note.path);
      fake.addFile("Child/Child.md", "replacement");
      release.resolve();

      await expect(pending).rejects.toThrow("identity changed");
      expect(child.path).toBe("Child");
      expect(fake.contents.get("Child/Child.md")).toBe("replacement");
    }
  });

  it.each([["Café", "Cafe\u0301"], ["A B", "A\u00a0B"]])(
    "uses the actual directory spelling for moves and explicit node paths: %s / %s", async (alias, actual) => {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      fake.addFolder(alias);
      fake.addFile(`${alias}/${alias}.md`, "other folder");
      fake.addFolder(actual);
      fake.addFile(`${actual}/${actual}.md`, "chosen folder");
      const attachment = fake.addFile("input.txt", "keep");
      const nodes = service(fake);

      const chosen = fake.requireFolder(actual);
      expect(await nodes.renameNode(chosen, chosen.name)).toBe(chosen);
      const canonical = fake.requireFile(`${actual}/${actual}.md`);
      await nodes.renameFile(canonical, canonical.name);
      expect(fake.renames).toEqual([]);
      await nodes.moveFile(attachment, actual);
      expect(attachment.path).toBe(`${actual}/input.txt`);
      const note = await nodes.createNodePath(`${actual}/Re\u0301sume\u0301`);
      expect(note.path).toBe(`${actual}/Résumé/Résumé.md`);
      expect(fake.requireFolder(alias).children).toEqual([fake.requireFile(`${alias}/${alias}.md`)]);
    },
  );

  it("supports case-only node and file renames on a case-insensitive adapter", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Alpha");
    fake.addFile("Alpha/Alpha.md");
    fake.addFile("Document.pdf");
    fake.app.vault.adapter.exists = async (path, sensitive) => sensitive ? fake.files.has(path)
      : [...fake.files.keys()].some((candidate) => candidate.toLowerCase() === path.toLowerCase());
    const nodes = service(fake);

    expect((await nodes.renameNode(source, "alpha")).path).toBe("alpha");
    expect(fake.requireFile("alpha/alpha.md")).toBeDefined();
    await nodes.renameFile(fake.requireFile("Document.pdf"), "document.pdf");
    expect(fake.requireFile("document.pdf")).toBeDefined();
    const mixed = fake.addFolder("Mixed");
    const mixedNote = fake.addFile("Mixed/mixed.md");
    expect(nodes.getCanonicalFile(mixed.path)).toBe(mixedNote);
    expect(await nodes.convertLeafNote(mixedNote)).toBe(mixedNote);
    await nodes.deleteFile(mixedNote);
    expect(fake.files.has("Mixed/mixed.md")).toBe(false);
  });

  it.each(["folder", "note", "file"] as const)("rejects an on-disk-only %s collision before a case-only rename", async (kind) => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Alpha");
    fake.addFile("Alpha/Alpha.md");
    const file = fake.addFile("Report.pdf");
    const diskOnly = kind === "folder" ? "alpha" : kind === "note" ? "Alpha/alpha.md" : "report.pdf";
    fake.app.vault.adapter.exists = async (path) => fake.files.has(path) || path === diskOnly;
    const nodes = service(fake);

    await expect(kind === "file" ? nodes.renameFile(file, "report.pdf") : nodes.renameNode(folder, "alpha"))
      .rejects.toThrow(`Path already exists: ${diskOnly}`);
    expect(fake.renames).toEqual([]);
  });

  it("does not use a cached alias to authorize an exact destination found on disk", async () => {
    const fake = new FakeObsidian();
    const file = fake.addFile("Report.pdf");
    const getEntry = fake.app.vault.getAbstractFileByPath;
    fake.app.vault.getAbstractFileByPath = (path) => path === "report.pdf" ? file : getEntry(path);
    fake.app.vault.adapter.exists = async (path) => fake.files.has(path) || path === "report.pdf";
    await expect(service(fake).renameFile(file, "report.pdf")).rejects.toThrow("Path already exists: report.pdf");
    expect(fake.renames).toEqual([]);
  });

  it("requires the source spelling on disk before accepting a case-insensitive alias", async () => {
    const fake = new FakeObsidian();
    const file = fake.addFile("Report.pdf");
    fake.app.vault.adapter.exists = async (path, sensitive) =>
      sensitive ? path === "REPORT.pdf" : path.toLowerCase() === "report.pdf";
    await expect(service(fake).renameFile(file, "report.pdf")).rejects.toThrow("Path already exists: report.pdf");
    expect(fake.renames).toEqual([]);
  });

  it("rejects a disk-only destination alias under a different, similarly spelled parent", async () => {
    const fake = new FakeObsidian();
    fake.addFolder("A");
    fake.addFolder("a");
    const file = fake.addFile("A/Report.pdf");
    fake.app.vault.adapter.exists = async (path, sensitive) =>
      fake.files.has(path) || (sensitive ? path === "a/REPORT.pdf" : path === "a/Report.pdf");
    await expect(service(fake).moveFile(file, "a")).rejects.toThrow("Path already exists: a/Report.pdf");
    expect(fake.renames).toEqual([]);
  });

  it("rolls back only an unchanged newly created node after a later workflow failure", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const nodes = service(fake);
    const note = await nodes.createNode("", "A", { body: "selected" });

    await nodes.rollbackCreatedNode(note);
    expect(fake.files.has("A")).toBe(false);
    expect(fake.files.has("A/A.md")).toBe(false);

    const changed = await nodes.createNode("", "B", { body: "selected" });
    await fake.app.vault.modify(changed, "external edit");
    await expect(nodes.rollbackCreatedNode(changed))
      .rejects.toThrow("concurrently modified created file");
    expect(fake.contents.get("B/B.md")).toBe("external edit");

    const occupied = await nodes.createNode("", "C", { body: "selected" });
    fake.addFile("C/external.md", "external");
    await expect(nodes.rollbackCreatedNode(occupied))
      .rejects.toThrow("changed created folder");
    expect(fake.requireFile("C/C.md")).toBe(occupied);
    expect(fake.requireFile("C/external.md")).toBeDefined();
  });

  it("creates a manual rank with the new note and rolls it back with the note", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "---\nfolder-nodes:\n  - order=manual\n---\n", { "folder-nodes": ["order=manual"] });
    const nodes = service(fake);
    const create = vi.spyOn(fake.app.vault, "create");
    const process = vi.spyOn(fake.app.vault, "process");
    const note = await nodes.createNode("", "A", { body: "selected" });
    expect(fake.contents.get(note.path)).toContain("rank=1024");
    expect(create).toHaveBeenCalledExactlyOnceWith(note.path, expect.stringContaining("rank=1024"));
    expect(process).not.toHaveBeenCalled();
    await nodes.rollbackCreatedNode(note);
    expect(fake.files.has("A")).toBe(false);
  });

  it("keeps the creation receipt when only its note was removed", async () => {
    const fake = new FakeObsidian();
    const nodes = service(fake);
    const note = await nodes.createNode("", "A");
    const folder = note.parent!;
    const trash = fake.app.fileManager.trashFile.bind(fake.app.fileManager);
    const dispatch = vi.spyOn(fake.app.fileManager, "trashFile").mockImplementation(async (entry) => {
      if (entry === note) await trash(entry);
    });

    await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow("Created artifacts retained at A");
    expect(fake.files.has("A/A.md")).toBe(false);
    expect(fake.requireFolder("A")).toBe(folder);

    dispatch.mockImplementation(trash);
    const userFile = fake.addFile("A/keep.md", "user content");
    await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow("Cannot roll back non-empty created folder: A");
    expect(fake.requireFile(userFile.path)).toBe(userFile);
    fake.remove(userFile.path);
    await nodes.rollbackCreatedNode(note);
    expect(fake.trashed).toEqual(["A/A.md", "A"]);
    expect(dispatch.mock.calls.map(([entry]) => entry)).toEqual([note, folder, folder]);
  });

  it("keeps the created folder when the host acknowledges trash without removing its note", async () => {
    const fake = new FakeObsidian();
    const nodes = service(fake);
    const note = await nodes.createNode("", "A", { body: "selected" });
    const trash = vi.spyOn(fake.app.fileManager, "trashFile").mockResolvedValue(undefined);

    await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow("Created artifacts retained at A/A.md, A");
    expect(trash).toHaveBeenCalledExactlyOnceWith(note);
    expect(fake.contents.get("A/A.md")).toBe("selected");
  });

  it("checks a created link target after earlier queued structural work has finished", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const nodes = service(fake);
    const note = await nodes.createNode("", "A");
    const deleteStarted = deferred();
    const finishDelete = deferred();
    const trash = fake.app.fileManager.trashFile.bind(fake.app.fileManager);
    fake.app.fileManager.trashFile = async (file) => {
      deleteStarted.resolve();
      await finishDelete.promise;
      await trash(file);
    };
    const deleting = nodes.deleteNode(note.parent!);
    await deleteStarted.promise;
    const write = vi.fn(async () => undefined);
    const attempted = expect(nodes.withUnchangedCreatedNode(note, write)).rejects.toThrow("identity changed");
    await Promise.resolve();
    finishDelete.resolve();
    await deleting;
    await attempted;
    expect(write).not.toHaveBeenCalled();
  });

  it("does not return a replacement note as a successful natural-order creation", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "natural order");
    const read = fake.app.vault.read.bind(fake.app.vault);
    let replaced = false;
    fake.app.vault.read = async (file) => {
      if (file.path === "Vault.md" && fake.files.has("A/A.md") && !replaced) {
        replaced = true;
        fake.remove("A/A.md");
        fake.addFile("A/A.md", "external replacement");
      }
      return read(file);
    };

    await expect(service(fake).createNode("", "A")).rejects.toMatchObject({
      cause: expect.objectContaining({ message: expect.stringContaining("identity changed") }),
    });
    expect(fake.contents.get("A/A.md")).toBe("external replacement");
    expect(fake.trashed).toEqual([]);
  });

  it("preserves the new note when it is moved into a replacement folder before creation finishes", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "natural order");
    const read = fake.app.vault.read.bind(fake.app.vault);
    let moved: TFile | null = null;
    fake.app.vault.read = async (file) => {
      if (file.path === "Vault.md" && fake.files.has("A/A.md") && moved === null) {
        moved = fake.requireFile("A/A.md");
        await fake.app.fileManager.renameFile(fake.requireFolder("A"), "Moved");
        fake.addFolder("A");
        await fake.app.fileManager.renameFile(moved, "A/A.md");
        fake.addFile("A/user.md", "external file");
      }
      return read(file);
    };

    await expect(service(fake).createNode("", "A", { body: "selected" })).rejects.toMatchObject({
      cause: expect.objectContaining({ message: expect.stringContaining("Ordering structure changed") }),
    });
    expect(fake.files.get("A/A.md")).toBe(moved);
    expect(fake.contents.get("A/A.md")).toBe("selected");
    expect(fake.contents.get("A/user.md")).toBe("external file");
    expect(fake.trashed).toEqual([]);
  });

  it("does not write a second time when an editor opens the newly ranked note during creation", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "---\nfolder-nodes:\n  - order=manual\n---\n");
    const create = fake.app.vault.create.bind(fake.app.vault);
    const process = vi.spyOn(fake.app.vault, "process");
    fake.app.vault.create = async (path, content) => {
      const file = await create(path, content);
      const pane = markdownEditorLeaf(file, "unsaved edit");
      fake.app.workspace.getLeavesOfType = () => [{ view: { file, editor: pane.leaf.view.editor } }] as never;
      return file;
    };

    const note = await service(fake).createNode("", "A");

    expect(fake.contents.get(note.path)).toContain("rank=1024");
    expect(process).not.toHaveBeenCalled();
  });

  it.each(["unchanged", "dirty", "multiple", "without-save", "unloaded"])(
    "keeps a creation claimed by a %s pane during the final rollback read", async (mode) => {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      const nodes = service(fake);
      const note = await nodes.createNode("", "A", { body: "initial body" });
      const buffer = mode === "unchanged" ? "initial body" : "new unsaved input";
      const pane = markdownEditorLeaf(note, buffer);
      const originalRead = fake.app.vault.read;
      fake.app.vault.read = async (file) => {
        const disk = await originalRead(file);
        const leaves = mode === "multiple" ? [pane.leaf, markdownEditorLeaf(note, buffer).leaf]
          : mode === "without-save" ? [{ view: { file: note, editor: pane.leaf.view.editor } }] : [pane.leaf];
        fake.app.workspace.getLeavesOfType = () => leaves as never;
        if (mode === "unloaded") nodes.dispose();
        return disk;
      };

      await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow("Created artifacts retained at A/A.md, A");
      expect(fake.requireFile("A/A.md")).toBe(note);
      expect(pane.value()).toBe(buffer);
      expect(fake.contents.get("A/A.md")).toBe("initial body");
      expect(fake.trashed).toEqual([]);
    },
  );

  it("keeps a replacement at the creation path during the final rollback read", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const nodes = service(fake);
    const note = await nodes.createNode("", "A", { body: "initial body" });
    const originalRead = fake.app.vault.read;
    fake.app.vault.read = async (file) => {
      const disk = await originalRead(file);
      fake.remove("A/A.md");
      fake.addFile("A/A.md", "replacement");
      return disk;
    };
    await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow("identity changed");
    expect(fake.contents.get("A/A.md")).toBe("replacement");
    expect(fake.trashed).toEqual([]);
  });

  it("keeps the created note when its folder receives another file during the rollback read", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const nodes = service(fake);
    const note = await nodes.createNode("", "A", { body: "initial body" });
    const read = fake.app.vault.read.bind(fake.app.vault);
    fake.app.vault.read = async (file) => {
      const disk = await read(file);
      if (file === note && !fake.files.has("A/external.md")) fake.addFile("A/external.md", "external edit");
      return disk;
    };

    await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow("changed created folder");
    expect(fake.contents.get(note.path)).toBe("initial body");
    expect(fake.contents.get("A/external.md")).toBe("external edit");
    expect(fake.trashed).toEqual([]);
  });

  it("keeps a saved edit that arrives while a rollback read returns old bytes", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const nodes = service(fake);
    const note = await nodes.createNode("", "A", { body: "initial body" });
    const read = fake.app.vault.read.bind(fake.app.vault);
    fake.app.vault.read = async (file) => {
      const disk = await read(file);
      if (file === note) await fake.app.vault.modify(note, "new saved edit");
      return disk;
    };

    await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow("concurrently modified created file");
    expect(fake.contents.get(note.path)).toBe("new saved edit");
    expect(fake.trashed).toEqual([]);
    expect(fake.modifyListeners.size).toBe(0);
  });

  it.each([false, true])("removes a ranked creation with its own rank write after unload=%s", async (unload) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "---\nfolder-nodes:\n  - order=manual\n---\n", { "folder-nodes": ["order=manual"] });
    fake.addFolder("A");
    const first = "---\nfolder-nodes:\n  - rank=1024\n---\nA body";
    fake.addFile("A/A.md", first);
    fake.addFolder("B");
    const second = "---\nfolder-nodes:\n  - rank=2048\n---\nB body";
    fake.addFile("B/B.md", second);
    const nodes = service(fake);

    const created = await nodes.createNode("", "C", { body: "selected" });
    expect(fake.contents.get("A/A.md")).toContain("rank=1024");
    expect(fake.contents.get("B/B.md")).toContain("rank=2048");
    expect(fake.contents.get(created.path)).toContain("rank=3072");
    if (unload) nodes.dispose();

    await nodes.rollbackCreatedNode(created);

    expect(fake.contents.get("A/A.md")).toBe(first);
    expect(fake.contents.get("B/B.md")).toBe(second);
    expect(fake.files.has("C")).toBe(false);
  });

  it("preserves externally moved creations and replacement objects at the original path", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Elsewhere");
    const nodes = service(fake);
    const note = await nodes.createNode("", "A", { body: "selected" });
    await fake.rename(note.parent!, "Elsewhere/A");
    await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow();
    expect(fake.requireFile("Elsewhere/A/A.md")).toBe(note);
    fake.addFolder("A");
    const replacement = fake.addFile("A/A.md", "replacement");
    await expect(nodes.rollbackCreatedNode(note)).rejects.toThrow();
    await expect(nodes.rollbackCreatedNode(replacement)).rejects.toThrow("creation receipt");
    expect(fake.contents.get("A/A.md")).toBe("replacement");
    expect(fake.trashed).toEqual([]);
  });

  it("does not reread a newly created Node Note before rollback registration", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const originalRead = fake.app.vault.read;
    fake.app.vault.read = async (file) => {
      if (file.path === "A/A.md") throw new Error("unexpected create-time read");
      return originalRead(file);
    };

    const created = await service(fake).createNode("", "A", { body: "body" });

    expect(created.path).toBe("A/A.md");
    expect(fake.contents.get("A/A.md")).toBe("body");
  });

  it("rolls back a newly created folder when note creation fails", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const originalCreate = fake.app.vault.create;
    fake.app.vault.create = async (path: string, source: string) => {
      if (path === "A/A.md") throw new Error("disk full");
      return originalCreate(path, source);
    };

    await expect(service(fake).createNode("", "A")).rejects.toThrow("disk full");
    expect(fake.files.has("A")).toBe(false);
    expect(fake.trashed).toContain("A");
  });

  it("creates every missing Node in an explicit unresolved-link path", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");

    const note = await service(fake).createNodePath("x/a", { alias: "b" });

    expect(note.path).toBe("x/a/a.md");
    expect(fake.requireFile("x/x.md")).toBeDefined();
    expect(fake.contents.get("x/a/a.md")).toBe("---\naliases:\n  - \"b\"\n---\n");
  });

  it("reuses a complete explicit-path ancestor without modifying it", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("x");
    fake.addFile("x/x.md", "existing");

    await service(fake).createNodePath("x/a");

    expect(fake.contents.get("x/x.md")).toBe("existing");
    expect(fake.contents.get("x/a/a.md")).toBe("");
  });

  it("rolls back every missing ancestor when explicit-path creation fails", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const originalCreate = fake.app.vault.create;
    fake.app.vault.create = async (path: string, source: string) => {
      if (path === "x/a/a.md") throw new Error("disk full");
      return originalCreate(path, source);
    };

    await expect(service(fake).createNodePath("x/a")).rejects.toThrow("disk full");
    expect(fake.files.has("x")).toBe(false);
    expect(fake.files.has("x/a")).toBe(false);
  });

  it("preserves existing long Root names and native renames while bounding explicitly new node names", async () => {
    const longName = "汉".repeat(100);
    const fake = new FakeObsidian(longName);
    const rootNote = fake.addFile(`${longName}.md`, "root body");
    const folder = fake.addFolder("A");
    const note = fake.addFile("A/A.md", "keep body");
    const nodes = service(fake);
    expect(nodes.rootNotePath()).toBe(`${longName}.md`);
    expect(nodes.getCanonicalFile("")).toBe(rootNote);
    await fake.rename(note, `A/${longName}.md`);
    await nodes.reconcileRenamed(note, "A/A.md");
    expect(folder.path).toBe(longName);
    expect(note.path).toBe(`${longName}/${longName}.md`);
    expect(nodes.getCanonicalFile(longName)).toBe(note);
    const renames = [...fake.renames];
    await nodes.renameNode(folder, longName);
    expect(fake.renames).toEqual(renames);
    const created = await nodes.createNode("", "文".repeat(100));
    const bounded = "文".repeat(84);
    expect(created.path).toBe(`${bounded}/${bounded}.md`);
    expect(fake.contents.get(note.path)).toBe("keep body");
    expect(fake.contents.get(rootNote.path)).toBe("root body");
  });

  it("keeps existing superscript device spellings and prefixes newly chosen node names", async () => {
    const fake = new FakeObsidian("COM¹");
    const rootNote = fake.addFile("COM¹.md", "root body");
    const legacy = fake.addFolder("LPT²");
    const note = fake.addFile("LPT²/LPT².md", "existing body");
    const nodes = service(fake);
    expect(nodes.getCanonicalFile("")).toBe(rootNote);
    await nodes.renameNode(legacy, "LPT²");
    expect(nodes.getCanonicalFile("LPT²")).toBe(note);
    expect(fake.renames).toEqual([]);
    expect((await nodes.createNode("", "LPT³.notes")).path).toBe("_LPT³.notes/_LPT³.notes.md");
    await nodes.renameNode(legacy, "COM²");
    expect(note.path).toBe("_COM²/_COM².md");
    expect(fake.contents.get(note.path)).toBe("existing body");
  });

  it("rejects reserved destination names before renaming an ordinary file", async () => {
    const fake = new FakeObsidian();
    const file = fake.addFile("report.pdf", "original data");
    const nodes = service(fake);
    for (const name of ["CoM².preview.pdf", "bad\u0001name.pdf", "NUL .log", "CONIN$.log", "CONOUT$"]) {
      await expect(nodes.renameFile(file, name)).rejects.toThrow("Invalid file name");
    }
    expect(fake.renames).toEqual([]);
    expect(fake.contents.get(file.path)).toBe("original data");
    await nodes.renameFile(file, "COM⁴.pdf");
    expect(file.path).toBe("COM⁴.pdf");
  });

  it("leaves the Vault root in place when the Root Node Note is natively renamed", async () => {
    const fake = new FakeObsidian();
    const note = fake.addFile("Vault.md", "root body");
    await fake.rename(note, "Home.md");

    await service(fake).reconcileRenamed(fake.requireFile("Home.md"), "Vault.md");

    expect(fake.app.vault.getRoot()).toBe(fake.root);
    expect(fake.root.path).toBe("/");
    expect(fake.requireFile("Home.md")).toBe(note);
    expect(fake.renames).toEqual([{ from: "Vault.md", to: "Home.md" }]);
  });

  it("leaves the source folder incomplete and the moved Node Note noncanonical", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const a = fake.addFolder("A");
    const note = fake.addFile("A/A.md", "body");
    fake.addFolder("B");
    fake.addFile("B/B.md");
    await fake.rename(note, "B/A.md");
    const moved = fake.requireFile("B/A.md");

    await service(fake).reconcileRenamed(moved, "A/A.md");

    expect(fake.files.has("A/A.md")).toBe(false);
    expect(fake.requireFile("B/A.md").path).toBe("B/A.md");
    expect(a.path).toBe("A");
  });

  it("rejects a stale migration preview before writing", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const nodes = service(fake);
    const preview = await nodes.scanAsync();
    fake.addFile("Late.md", "late");

    await expect(nodes.migrate(preview)).rejects.toThrow("changed after preview");
    expect(fake.requireFile("Late.md").path).toBe("Late.md");
  });

  it("consumes expected internal events at the event boundary", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    await service(fake).createNode("", "A");
    const nodes = service(fake);
    await nodes.createNode("", "B");

    expect(nodes.consumeExpectedEvent("create", "B")).toBe(true);
    expect(nodes.consumeExpectedEvent("create", "B/B.md")).toBe(true);
    expect(nodes.consumeExpectedEvent("create", "B/B.md")).toBe(false);
  });

  it("renames the folder without creating a stray note when its canonical note is renamed in place", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    const note = fake.addFile("A/A.md", "body");
    await fake.rename(note, "A/B.md");

    await service(fake).reconcileRenamed(fake.requireFile("A/B.md"), "A/A.md");

    expect(folder.path).toBe("B");
    expect(fake.requireFile("B/B.md").path).toBe("B/B.md");
    expect(fake.files.has("B/A.md")).toBe(false);
  });

  it("fails closed when an external folder rename leaves two possible canonical notes", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    fake.addFile("A/A.md", "old");
    await fake.rename(folder, "B");
    fake.addFile("B/B.md", "new");

    await expect(service(fake).reconcileRenamed(fake.requireFolder("B"), "A")).rejects.toThrow("rename conflict");
    expect(fake.requireFile("B/A.md")).toBeDefined();
    expect(fake.requireFile("B/B.md")).toBeDefined();
  });

  it("keeps structure scans read-only", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("A");
    fake.addFolder("A/C");
    fake.addFile("A/Leaf.md", "leaf");

    const scan = await service(fake).scanAsync();

    expect(fake.files.has("A/A.md")).toBe(false);
    expect(fake.files.has("A/C/C.md")).toBe(false);
    expect(fake.requireFile("A/Leaf.md")).toBeDefined();
    expect(scan.missingNodeNotes).toEqual(["A", "A/C"]);
    expect(scan.leafMoves.map(({ sourcePath }) => sourcePath)).toEqual(["A/Leaf.md"]);
  });

  it.each(["user", "unload"])("cancels a %s preview without changing the Vault", async (reason) => {
    const fake = new FakeObsidian();
    for (let index = 0; index < 600; index += 1) fake.addFolder(`Folder-${index}`);
    fake.addFile("Loose.md", "keep this note");
    const nodes = service(fake);
    const before = [...fake.files.keys()];
    const controller = new AbortController();
    const preview = nodes.scanAsync(() => {
      if (reason === "unload") nodes.dispose();
      else controller.abort(new Error("preview cancelled"));
    }, controller.signal);
    await expect(preview).rejects.toThrow(reason === "unload" ? "service unloaded" : "preview cancelled");
    expect([...fake.files.keys()]).toEqual(before);
    expect(fake.contents.get("Loose.md")).toBe("keep this note");
    expect(fake.renames).toEqual([]);
    expect(fake.files.has("Vault.md")).toBe(false);
  });

  it("treats native folder and note creation as valid managed Vault state", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("FolderOnly");
    fake.addFile("Loose.md", "ordinary");
    const nodes = service(fake);

    expect(fake.files.has("FolderOnly/FolderOnly.md")).toBe(false);
    expect(fake.requireFile("Loose.md")).toBeDefined();
    expect((await nodes.scanAsync()).missingNodeNotes).toEqual(["FolderOnly"]);
    expect((await nodes.scanAsync()).leafMoves.map(({ sourcePath }) => sourcePath)).toEqual(["Loose.md"]);
  });

  it("rejects queued structural writes and rolls back an in-flight create after dispose", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const nodes = service(fake);
    const originalCreateFolder = fake.app.vault.createFolder;
    let releaseCreate!: () => void;
    const createBlocked = new Promise<void>((resolve) => { releaseCreate = resolve; });
    let markFolderCreated!: () => void;
    const folderCreated = new Promise<void>((resolve) => { markFolderCreated = resolve; });
    fake.app.vault.createFolder = async (path: string) => {
      const folder = await originalCreateFolder(path);
      if (path === "A") {
        markFolderCreated();
        await createBlocked;
      }
      return folder;
    };

    const first = nodes.createNode("", "A");
    await folderCreated;
    const queued = nodes.createNode("", "B");
    nodes.dispose();
    releaseCreate();

    await expect(first).rejects.toThrow("service unloaded");
    await expect(queued).rejects.toThrow("service unloaded");
    expect(fake.files.has("A")).toBe(false);
    expect(fake.files.has("A/A.md")).toBe(false);
    expect(fake.files.has("B")).toBe(false);
    expect(fake.trashed).toContain("A");
  });

  it("rejects queued rename, move, merge and delete after disposal", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "keep source");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "keep target");
    const nodes = service(fake);
    const pending = [
      nodes.renameNode(source, "Renamed"),
      nodes.moveNode(source, "Target"),
      nodes.mergeNode(source, target),
      nodes.deleteNode(source),
    ];
    nodes.dispose();
    const results = await Promise.allSettled(pending);
    expect(results.every((result) => result.status === "rejected")).toBe(true);
    expect(fake.contents.get("Source/Source.md")).toBe("keep source");
    expect(fake.contents.get("Target/Target.md")).toBe("keep target");
    expect(fake.renames).toEqual([]);
    expect(fake.trashed).toEqual([]);
  });

  it("undoes an in-flight folder rename when disposal prevents the matching note rename", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    fake.addFile("A/A.md", "keep");
    const nodes = service(fake);
    const rename = fake.app.fileManager.renameFile;
    fake.app.fileManager.renameFile = async (entry, path) => {
      await rename(entry, path);
      if (path === "B") nodes.dispose();
    };
    await expect(nodes.renameNode(folder, "B")).rejects.toThrow("service unloaded");
    expect(fake.contents.get("A/A.md")).toBe("keep");
    expect(fake.files.has("B")).toBe(false);
  });

  it("rejects a migration disposed before its queued operation can write", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFile("Leaf.md", "leaf");
    const nodes = service(fake);
    const preview = await nodes.scanAsync();

    nodes.dispose();

    await expect(nodes.migrate(preview)).rejects.toThrow("service unloaded");
    expect(fake.requireFile("Leaf.md")).toBeDefined();
    expect(fake.files.has("Leaf")).toBe(false);
    expect(fake.renames).toEqual([]);
  });

  it("keeps bulk organization previews read-only", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFile("First.md", "first");
    fake.addFile("Second.md", "second");
    const nodes = service(fake);
    const scan = await nodes.scanAsync();
    expect(fake.requireFile("First.md")).toBeDefined();
    expect(fake.requireFile("Second.md")).toBeDefined();
    expect(fake.files.has("First")).toBe(false);
    expect(fake.files.has("Second")).toBe(false);
    expect(fake.renames).toEqual([]);
    expect(scan.leafMoves.map(({ sourcePath }) => sourcePath)).toEqual(["First.md", "Second.md"]);
  });

  it("rolls back moved merge entries when target writing fails", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "source body");
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = async (file, update) => {
      if (file.path === "Target/Target.md") throw new Error("write failed");
      return originalProcess(file, update);
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("write failed");

    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.files.has("Target/asset.bin")).toBe(false);
    expect(fake.requireFolder("Source")).toBeDefined();
  });

  it("never overwrites a merge target changed before the first owned write", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "source body");
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = async (file, update) => {
      if (file.path === "Target/Target.md") {
        fake.contents.set(file.path, "concurrent edit");
        fake.frontmatters.set(file.path, {});
      }
      return originalProcess(file, update);
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("target Node Note changed");
    expect(fake.contents.get("Target/Target.md")).toBe("concurrent edit");
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
  });

  it("rejects dirty source and target editors before a merge writes anything", async () => {
    for (const role of ["source", "target"] as const) {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      const source = fake.addFolder("Source");
      const sourceNote = fake.addFile("Source/Source.md", "source disk body");
      fake.addFile("Source/asset.bin", "asset");
      const target = fake.addFolder("Target");
      const targetNote = fake.addFile("Target/Target.md", "target disk body");
      const note = role === "source" ? sourceNote : targetNote;
      const open = markdownEditorLeaf(note, `${role} unsaved editor body`);
      fake.app.workspace.getLeavesOfType = vi.fn(() => [open.leaf] as never);

      await expect(service(fake).mergeNode(source, target)).rejects.toThrow(`${role} Node Note is open`);

      expect(fake.renames).toEqual([]);
      expect(fake.trashed).toEqual([]);
      expect(fake.contents.get("Source/Source.md")).toBe("source disk body");
      expect(fake.contents.get("Target/Target.md")).toBe("target disk body");
      expect(open.value()).toContain("unsaved editor body");
    }
  });

  it("rejects a merge when either Node Note is open in multiple editors", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "source body");
    const target = fake.addFolder("Target");
    const targetNote = fake.addFile("Target/Target.md", "target body");
    const first = markdownEditorLeaf(targetNote, "target body");
    const second = markdownEditorLeaf(targetNote, "target body");
    fake.app.workspace.getLeavesOfType = vi.fn(() => [first.leaf, second.leaf] as never);

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("multiple editors");
    expect(fake.renames).toEqual([]);
    expect(fake.trashed).toEqual([]);
  });

  it("preserves an external edit injected after the merge property write", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "---\ncategory: source\n---\nsource body", { category: "source" });
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "---\ntitle: Target\n---\ntarget body", { title: "Target" });
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    let targetWrites = 0;
    fake.app.vault.process = async (file, update) => {
      const published = await originalProcess(file, update);
      if (file.path === "Target/Target.md" && ++targetWrites === 1) {
        fake.contents.set(file.path, `${published}\nexternal after properties`);
        fake.frontmatters.set(file.path, { title: "Target", category: "source" });
      }
      return published;
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("rollback was incomplete");

    expect(fake.contents.get("Target/Target.md")).toContain("external after properties");
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.requireFolder("Source")).toBeDefined();
  });

  it("preserves an external edit injected after the merge body write", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "---\ncategory: source\n---\nsource body", { category: "source" });
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "---\ntitle: Target\n---\ntarget body", { title: "Target" });
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    let targetWrites = 0;
    fake.app.vault.process = async (file, update) => {
      const published = await originalProcess(file, update);
      if (file.path === "Target/Target.md" && ++targetWrites === 2) {
        fake.contents.set(file.path, `${published}\nexternal after body`);
      }
      return published;
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("rollback was incomplete");

    expect(fake.contents.get("Target/Target.md")).toContain("external after body");
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.requireFolder("Source")).toBeDefined();
  });

  it("rolls a merge back if the source Note changes before trash", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    const sourceNote = fake.addFile("Source/Source.md", "source body");
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = async (file, update) => {
      const published = await originalProcess(file, update);
      if (file.path === "Target/Target.md") {
        fake.contents.set(sourceNote.path, "source body\nexternal source edit");
      }
      return published;
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("source Node Note changed");

    expect(fake.contents.get("Source/Source.md")).toContain("external source edit");
    expect(fake.contents.get("Target/Target.md")).toBe("target body");
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.files.has("Source")).toBe(true);
  });

  it("rechecks source content after the final target validation before trash", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    const sourceNote = fake.addFile("Source/Source.md", "source body");
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const originalRead = fake.app.vault.read.bind(fake.app.vault);
    let targetReads = 0;
    fake.app.vault.read = async (file) => {
      const content = await originalRead(file);
      if (file.path === "Target/Target.md" && ++targetReads === 5) {
        fake.contents.set(sourceNote.path, "source body\nlate source edit");
      }
      return content;
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("source Node Note changed");

    expect(fake.contents.get("Source/Source.md")).toContain("late source edit");
    expect(fake.contents.get("Target/Target.md")).toBe("target body");
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.files.has("Source")).toBe(true);
  });

  it("preserves a same-path source Note replacement before trash", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    const sourceNote = fake.addFile("Source/Source.md", "source body");
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    let replaced = false;
    fake.app.vault.process = async (file, update) => {
      const published = await originalProcess(file, update);
      if (!replaced && file.path === "Target/Target.md") {
        replaced = true;
        fake.remove(sourceNote.path);
        fake.addFile("Source/Source.md", "replacement source body");
      }
      return published;
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("identity changed during operation");

    expect(fake.contents.get("Source/Source.md")).toBe("replacement source body");
    expect(fake.contents.get("Target/Target.md")).toBe("target body");
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.files.has("Source")).toBe(true);
  });

  it("preserves a child added to the source while merge is in progress", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "source body");
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    let added = false;
    fake.app.vault.process = async (file, update) => {
      const published = await originalProcess(file, update);
      if (!added && file.path === "Target/Target.md") {
        added = true;
        fake.addFile("Source/new.bin", "concurrent child");
      }
      return published;
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("source structure changed");

    expect(fake.requireFile("Source/new.bin")).toBeDefined();
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.contents.get("Target/Target.md")).toBe("target body");
    expect(fake.files.has("Source")).toBe(true);
  });

  it("preserves typing that starts in the source editor while merge is in progress", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    const sourceNote = fake.addFile("Source/Source.md", "source body");
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const typing = markdownEditorLeaf(sourceNote, "source body\nunsaved typing");
    let leaves: unknown[] = [];
    fake.app.workspace.getLeavesOfType = vi.fn(() => leaves as never);
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = async (file, update) => {
      const published = await originalProcess(file, update);
      if (file.path === "Target/Target.md") leaves = [typing.leaf];
      return published;
    };

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("source Node Note is open");

    expect(typing.value()).toContain("unsaved typing");
    expect(fake.contents.get("Target/Target.md")).toBe("target body");
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.files.has("Source")).toBe(true);
  });

  it.each([1, 2])("stops merge write %i after disposal while preserving rollback", async (stopAt) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "---\ncategory: source\n---\nsource body");
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const nodes = service(fake);
    const process = fake.app.vault.process.bind(fake.app.vault);
    const published: string[] = [];
    let calls = 0;
    fake.app.vault.process = async (file, update) => {
      if (++calls === stopAt) nodes.dispose();
      const result = await process(file, update);
      published.push(result);
      return result;
    };

    await expect(nodes.mergeNode(source, target)).rejects.toThrow("service unloaded");
    expect(published).toHaveLength(stopAt === 1 ? 0 : 2);
    expect(published.some((content) => content.includes("Merged from"))).toBe(false);
    expect(fake.contents.get("Target/Target.md")).toBe("target body");
    expect(fake.requireFile("Source/asset.bin")).toBeDefined();
    expect(fake.trashed).toEqual([]);
  });

  it.each(["edit", "replace", "open"])("preserves source when target changes during final source read: %s", async (change) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    const sourceNote = fake.addFile("Source/Source.md", "source body");
    const target = fake.addFolder("Target");
    const targetNote = fake.addFile("Target/Target.md", "target body");
    const read = fake.app.vault.read.bind(fake.app.vault);
    let reads = 0;
    fake.app.vault.read = async (file) => {
      const content = await read(file);
      if (file === sourceNote && ++reads === 4) {
        if (change === "edit") await fake.app.vault.modify(targetNote, "external target edit");
        if (change === "replace") {
          fake.remove(targetNote.path);
          fake.addFile(targetNote.path, "external replacement");
        }
        if (change === "open") {
          const editor = markdownEditorLeaf(targetNote, "unsaved target edit");
          fake.app.workspace.getLeavesOfType = vi.fn(() => [editor.leaf] as never);
        }
      }
      return content;
    };
    await expect(service(fake).mergeNode(source, target)).rejects.toThrow();
    expect(fake.files.get(sourceNote.path)).toBe(sourceNote);
    expect(fake.trashed).toEqual([]);
    if (change === "edit") expect(fake.contents.get(targetNote.path)).toBe("external target edit");
    if (change === "replace") expect(fake.contents.get(targetNote.path)).toBe("external replacement");
    expect(fake.modifyListeners.size).toBe(0);
  });

  it.each(["Source/renamed.bin", "Elsewhere/b.bin"])("does not seize a pending child moved to %s", async (externalPath) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "source");
    fake.addFile("Source/a.bin", "a");
    const pending = fake.addFile("Source/b.bin", "b");
    fake.addFolder("Elsewhere");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target");
    const rename = fake.app.fileManager.renameFile.bind(fake.app.fileManager);
    fake.app.fileManager.renameFile = async (file, path) => {
      await rename(file, path);
      if (path === "Target/a.bin") await fake.rename(pending, externalPath);
    };
    await expect(service(fake).mergeNode(source, target)).rejects.toThrow();
    expect(fake.files.get(externalPath)).toBe(pending);
    expect(fake.files.has("Source/a.bin")).toBe(true);
    expect(fake.trashed).toEqual([]);
  });

  it("removes a source file BOM before appending plain Markdown", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "\uFEFF# Heading\r\nbody");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target");
    await service(fake).mergeNode(source, target);
    expect(fake.contents.get("Target/Target.md")).toBe("target\n\n## Merged from Source\n\n# Heading\r\nbody");
    expect(fake.modifyListeners.size).toBe(0);
  });

  it.each(["{title: Target}", "title: Target\nnested:\n  values:\n    - one\n    - two"])("keeps merged YAML valid for %s", async (yaml) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "\uFEFF---\r\ncategory: source\r\n---\r\n# Heading");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", `---\n${yaml}\n---\ntarget`);
    await service(fake).mergeNode(source, target);
    const result = fake.contents.get("Target/Target.md") ?? "";
    expect(parseYaml(result.split("---")[1] ?? "")).toEqual({
      ...(parseYaml(yaml) as Record<string, unknown>), category: "source",
    });
    expect(result).toContain("## Merged from Source\n\n# Heading");
  });

  it("treats a dispatched source trash as committed even if unload follows", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "source");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target");
    const nodes = service(fake);
    const trash = fake.app.fileManager.trashFile.bind(fake.app.fileManager);
    fake.app.fileManager.trashFile = async (file) => {
      nodes.dispose();
      await trash(file);
    };
    await nodes.mergeNode(source, target);
    expect(fake.files.has("Source")).toBe(false);
    expect(fake.contents.get("Target/Target.md")).toContain("Merged from Source\n\nsource");
    expect(fake.modifyListeners.size).toBe(0);
  });

  it.each(["no-op", "late rejection", "partial removal", "replacement"] as const)("settles a merge after source trash: %s", async (outcome) => {
    const fake = new FakeObsidian();
    const source = fake.addFolder("Source");
    const sourceNote = fake.addFile("Source/Source.md", "source");
    const asset = fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    const targetNote = fake.addFile("Target/Target.md", "target");
    const trash = fake.app.fileManager.trashFile.bind(fake.app.fileManager);
    vi.spyOn(fake.app.fileManager, "trashFile").mockImplementation(async (entry) => {
      if (outcome === "no-op") return;
      await trash(outcome === "partial removal" ? sourceNote : entry);
      if (outcome === "replacement") {
        fake.addFolder("Source");
        fake.addFile("Source/Source.md", "replacement");
      }
      throw new Error("source trash failed");
    });

    const merge = service(fake).mergeNode(source, target);
    if (outcome === "no-op") {
      await expect(merge).rejects.toThrow(/Source/u);
      expect(fake.requireFile("Source/Source.md")).toBe(sourceNote);
      expect(fake.requireFile("Source/asset.bin")).toBe(asset);
      expect(fake.contents.get(targetNote.path)).toBe("target");
    } else {
      if (outcome === "late rejection") await merge;
      else await expect(merge).rejects.toThrow(/Source.*Target/u);
      expect(fake.contents.get("Source/Source.md")).toBe(outcome === "replacement" ? "replacement" : undefined);
      expect(fake.files.has("Source")).toBe(outcome !== "late rejection");
      expect(fake.requireFile("Target/asset.bin")).toBe(asset);
      expect(fake.contents.get(targetNote.path)).toContain("Merged from Source\n\nsource");
    }
  });

  it.each(["child rename", "body write"] as const)("compensates a merge when %s takes effect and rejects", async (fault) => {
    const fake = new FakeObsidian();
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "original source");
    const asset = fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    const targetNote = fake.addFile("Target/Target.md", "original target");
    const rename = fake.app.fileManager.renameFile.bind(fake.app.fileManager);
    const process = fake.app.vault.process.bind(fake.app.vault);
    vi.spyOn(fake.app.fileManager, "renameFile").mockImplementation(async (entry, path) => {
      await rename(entry, path);
      if (fault === "child rename" && path === "Target/asset.bin") throw new Error("late acknowledgement");
    });
    vi.spyOn(fake.app.vault, "process").mockImplementation(async (file, update) => {
      const updated = await process(file, update);
      if (fault === "body write" && file === targetNote && updated.includes("Merged from")) throw new Error("late acknowledgement");
      return updated;
    });

    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("late acknowledgement");
    expect(fake.requireFile("Source/asset.bin")).toBe(asset);
    expect(fake.files.has("Target/asset.bin")).toBe(false);
    expect(fake.contents.get(targetNote.path)).toBe("original target");
    expect(fake.trashed).toHaveLength(0);
  });

  it("reports a non-Markdown file occupying a migration target folder path", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFile("Leaf", "binary");
    fake.addFile("Leaf.md", "leaf");

    expect((await service(fake).scanAsync()).conflicts[0]?.reason).toContain("occupied by a file");
  });

  it.each(["already present", "planned by a leaf move"])(
    "blocks a folder occupying a canonical note path in the preview: %s", async (collision) => {
      for (const parent of ["", "A"]) {
        const fake = new FakeObsidian();
        if (parent !== "") {
          fake.addFile("Vault.md");
          fake.addFolder(parent);
        }
        const target = parent === "" ? "Vault.md" : "A/A.md";
        if (collision === "already present") {
          fake.addFolder(target);
          if (parent !== "") fake.addFile("A.md", "leaf targeting occupied note path");
        } else fake.addFile(`${target}.md`, "keep");
        fake.addFile("Loose.md", "keep this too");
        const nodes = service(fake);
        const before = new Map(fake.files);
        const preview = await nodes.scanAsync();
        expect(preview.conflicts.some(({ reason }) => reason.includes(target))).toBe(true);
        expect(preview.leafMoves.map(({ sourcePath }) => sourcePath)).toEqual(["Loose.md"]);
        if (collision === "already present") expect(preview.missingNodeNotes).not.toContain(parent);
        await expect(nodes.migrate(preview)).rejects.toThrow("blocking conflicts");
        expect(fake.files).toEqual(before);
        expect(fake.renames).toEqual([]);
        expect(fake.trashed).toEqual([]);
      }
    },
  );

  it("keeps the configuration directory reserved when it is absent from the file inventory", async () => {
    const fake = new FakeObsidian();
    fake.app.vault.configDir = "Vault.md";
    fake.addFile("Vault.md.md", "leave in place");
    const nodes = service(fake);
    const scan = await nodes.scanAsync();
    expect(scan.missingNodeNotes).toEqual([]);
    expect(scan.leafMoves).toEqual([]);
    expect(scan.conflicts).toHaveLength(2);
    await expect(nodes.migrate(scan)).rejects.toThrow("blocking conflicts");
    expect(fake.renames).toEqual([]);
    expect(fake.trashed).toEqual([]);

    fake.app.vault.configDir = "Settings";
    fake.addFile("Settings.md");
    const next = await nodes.scanAsync();
    expect(next.conflicts).toContainEqual({ path: "Settings.md", reason: "Target belongs to an unmanaged folder: Settings" });
  });

  it.each([["Case", "case"], ["Café", "Cafe\u0301"]])(
    "counts canonical notes in their actual parent folders: %s and %s", async (first, second) => {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      fake.addFolder(first);
      fake.addFolder(second);
      const original = fake.addFile(`${first}/${first}.MD`, "original");
      const nodes = service(fake);

      const preview = await nodes.scanAsync();
      expect(preview.missingNodeNotes).toEqual([second]);
      expect(preview.conflicts).toEqual([]);
      await nodes.migrate(preview);
      expect(fake.requireFile(original.path)).toBe(original);
      expect(fake.contents.get(original.path)).toBe("original");
      expect(nodes.getCanonicalFile(second)?.path).toBe(`${second}/${second}.md`);
      expect((await nodes.scanAsync()).conflicts).toEqual([]);
    },
  );

  it.each([["A", "a"], ["Café", "Cafe\u0301"]])(
    "organizes each leaf into its exact existing sibling folder: %s and %s", async (first, second) => {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      const entries = [first, second].map((name) => ({
        name, folder: fake.addFolder(name), note: fake.addFile(`${name}.MD`, `body of ${name}`),
      }));
      const nodes = service(fake);
      const preview = await nodes.scanAsync();
      expect(preview.conflicts).toEqual([]);
      expect(preview.missingNodeNotes).toEqual([]);
      expect(preview.leafMoves).toHaveLength(2);
      for (const { name, note } of entries) {
        expect(preview.leafMoves).toContainEqual({ sourcePath: note.path, targetPath: `${name}/${name}.md`, existingFolder: true });
      }
      await nodes.migrate(preview);
      for (const { name, folder, note } of entries) {
        expect(note.parent).toBe(folder);
        expect(fake.requireFile(`${name}/${name}.md`)).toBe(note);
        expect(fake.contents.get(note.path)).toBe(`body of ${name}`);
      }
      expect((await nodes.scanAsync()).leafMoves).toEqual([]);
    },
  );

  it("stops before the first move if the host resolves two physical target folders to the same entry", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    for (const name of ["A", "a"]) {
      fake.addFolder(name);
      fake.addFile(`${name}.md`, name);
    }
    const nodes = service(fake);
    const preview = await nodes.scanAsync();
    const lookup = fake.app.vault.getAbstractFileByPath.bind(fake.app.vault);
    vi.spyOn(fake.app.vault, "getAbstractFileByPath").mockImplementation((path) => lookup(path === "a" ? "A" : path));
    await expect(nodes.migrate(preview)).rejects.toThrow("identity changed");
    expect(fake.renames).toEqual([]);
    expect(fake.trashed).toEqual([]);
  });

  it("requires a fresh preview when a planned new folder already exists at apply time", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFile("Topic.md");
    const nodes = service(fake);
    const preview = await nodes.scanAsync();
    fake.addFolder("Topic");
    await expect(nodes.migrate(preview)).rejects.toThrow("changed after preview");
    expect(fake.renames).toEqual([]);
  });

  it("reports ambiguous case-only Root Node Notes instead of choosing one", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFile("vault.md");
    const preview = await service(fake).scanAsync();
    expect(preview.conflicts[0]?.reason).toContain("Multiple Root Node Notes");
    expect(preview.leafMoves).toEqual([]);
  });

  it("serializes competing creates and leaves exactly one complete node", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const nodes = service(fake);

    const results = await Promise.allSettled([nodes.createNode("", "A"), nodes.createNode("", "A")]);

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(results.filter(({ status }) => status === "rejected")).toHaveLength(1);
    expect(fake.requireFile("A/A.md")).toBeDefined();
  });

  it("opens and repairs missing node notes idempotently", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    const nodes = service(fake);
    const first = await nodes.createMissingNodeNote(folder);
    const second = await nodes.createMissingNodeNote(folder);
    await nodes.openFolderNode("A", true);
    expect(first).toBe(second);
    expect(fake.opened).toEqual(["A/A.md"]);
  });

  it("completes a folder with its matching leaf Markdown when available", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    const leaf = fake.addFile("A.md", "existing body");

    const completed = await service(fake).completeFolder(folder);

    expect(completed).toBe(leaf);
    expect(completed.path).toBe("A/A.md");
    expect(fake.contents.get("A/A.md")).toBe("existing body");
  });

  it("completes a folder from a case-only matching leaf without creating a second folder", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    const leaf = fake.addFile("a.md", "existing body");
    fake.app.vault.adapter.exists = async (path, sensitive) => sensitive ? fake.files.has(path)
      : [...fake.files.keys()].some((candidate) => candidate.toLowerCase() === path.toLowerCase());

    const completed = await service(fake).completeFolder(folder);

    expect(completed).toBe(leaf);
    expect(completed.path).toBe("A/A.md");
    expect(fake.files.has("a")).toBe(false);
  });

  it.each(["convert", "complete"])("uses the exact matching sibling regardless of insertion order: %s", async (action) => {
    const fake = new FakeObsidian();
    const other = fake.addFolder("case");
    const selected = fake.addFolder("Case");
    const leaf = fake.addFile("Case.md", "keep");
    const nodes = service(fake);
    const result = action === "convert" ? await nodes.convertLeafNote(leaf) : await nodes.completeFolder(selected);
    expect(result).toBe(leaf);
    expect(result.parent).toBe(selected);
    expect(other.children).toEqual([]);
  });

  it("requires explicit folder selection for a differently spelled counterpart", async () => {
    const fake = new FakeObsidian();
    const selected = fake.addFolder("Case");
    const leaf = fake.addFile("case.md", "keep");
    const nodes = service(fake);
    await expect(nodes.convertLeafNote(leaf)).rejects.toThrow(/spelling|case/iu);
    expect(fake.renames).toEqual([]);
    expect(await nodes.completeFolder(selected)).toBe(leaf);
  });

  it("refuses an ambiguous spelling match during explicit completion", async () => {
    const fake = new FakeObsidian();
    const selected = fake.addFolder("Case");
    fake.addFolder("case");
    fake.addFile("CASE.md");
    await expect(service(fake).completeFolder(selected)).rejects.toThrow(/ambiguous/iu);
    expect(fake.renames).toEqual([]);
  });

  it.each(["Vault", "Parent/Parent"])("preserves the parent Node Note while completing %s", async (path) => {
    const fake = new FakeObsidian();
    const parent = path === "Vault" ? fake.root : fake.addFolder("Parent");
    const name = parent === fake.root ? "Vault.md" : "Parent/Parent.md";
    const owner = fake.addFile(name, "parent");
    const incomplete = fake.addFolder(path);
    const completed = await service(fake).completeFolder(incomplete);
    expect(completed.parent).toBe(incomplete);
    expect(fake.requireFile(name)).toBe(owner);
    expect(fake.contents.get(name)).toBe("parent");
    expect(fake.renames).toEqual([]);
  });

  it.each(["create", "complete", "convert", "adopt"])("rejects ambiguous Node Notes before %s can write", async (action) => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Case");
    const first = fake.addFile("Case/CASE.MD", "first");
    fake.addFile("Case/case.md", "second");
    const leaf = fake.addFile("Case/Other.md", "other");
    const before = new Map(fake.contents);
    const nodes = service(fake);
    const result = action === "create" ? nodes.createMissingNodeNote(folder)
      : action === "complete" ? nodes.completeFolder(folder)
        : action === "convert" ? nodes.convertLeafNote(first) : nodes.useAsNodeNote(folder, leaf);
    await expect(result).rejects.toThrow(/multiple canonical/iu);
    expect(fake.contents).toEqual(before);
    expect(fake.renames).toEqual([]);
  });

  it.each(["convert", "adopt"])("preserves an existing variant of the target Node Note during %s", async (action) => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Case");
    const owned = fake.addFile("Case/CASE.MD", "owner");
    const leaf = fake.addFile(action === "convert" ? "Case.md" : "Case/Other.md", "leaf");
    const nodes = service(fake);
    await expect(action === "convert" ? nodes.convertLeafNote(leaf) : nodes.useAsNodeNote(folder, leaf))
      .rejects.toThrow(/already exists/iu);
    expect(nodes.getCanonicalFile("Case")).toBe(owned);
    expect(fake.renames).toEqual([]);
    expect(await nodes.createMissingNodeNote(folder)).toBe(owned);
    expect(await nodes.completeFolder(folder)).toBe(owned);
  });

  it.each(["convert", "complete"])("uses the original Unicode sibling when both spellings exist: %s", async (action) => {
    const fake = new FakeObsidian();
    const composed = fake.addFolder("Café");
    const decomposed = fake.addFolder("Cafe\u0301");
    const a = fake.addFile("Café.md", "one");
    const b = fake.addFile("Cafe\u0301.md", "two");
    const nodes = service(fake);
    expect(await (action === "convert" ? nodes.convertLeafNote(b) : nodes.completeFolder(decomposed))).toBe(b);
    expect(b.parent).toBe(decomposed);
    expect(await (action === "convert" ? nodes.convertLeafNote(a) : nodes.completeFolder(composed))).toBe(a);
    expect(a.parent).toBe(composed);
  });

  it("keeps both entries when a file already occupies a sibling spelling of the target folder", async () => {
    const fake = new FakeObsidian();
    const leaf = fake.addFile("Case.md", "leaf");
    const other = fake.addFile("CASE", "file");
    await expect(service(fake).convertLeafNote(leaf)).rejects.toThrow(/occupied by a file/iu);
    expect(fake.requireFile("Case.md")).toBe(leaf);
    expect(fake.requireFile("CASE")).toBe(other);
    expect(fake.renames).toEqual([]);
  });

  it("rechecks canonical ownership after checking the destination on disk", async () => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Case");
    const leaf = fake.addFile("Case.md", "leaf");
    const exists = fake.app.vault.adapter.exists.bind(fake.app.vault.adapter);
    fake.app.vault.adapter.exists = async (path) => {
      if (path === "Case/Case.md") fake.addFile("Case/case.MD", "sync");
      return exists(path);
    };
    const nodes = service(fake);
    await expect(nodes.completeFolder(folder)).rejects.toThrow(/already exists/iu);
    expect(fake.requireFile("Case.md")).toBe(leaf);
    expect(nodes.getCanonicalFile(folder.path)?.path).toBe("Case/case.MD");
    expect(fake.renames).toEqual([]);
  });

  it.each(["create", "complete", "convert", "adopt"])("blocks a directory occupying the canonical filename during %s", async (action) => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Case");
    const occupied = fake.addFolder("Case/case.MD");
    const leaf = fake.addFile(action === "adopt" ? "Case/other.md" : "Case.md", "keep");
    const nodes = service(fake);
    const result = action === "create" ? nodes.createMissingNodeNote(folder)
      : action === "complete" ? nodes.completeFolder(folder)
        : action === "convert" ? nodes.convertLeafNote(leaf) : nodes.useAsNodeNote(folder, leaf);
    await expect(result).rejects.toThrow(/occupied by a folder/iu);
    expect(occupied.parent).toBe(folder);
    expect(fake.files.has("Case/Case.md")).toBe(false);
    expect(fake.renames).toEqual([]);
  });

  it.each(["create", "convert"])("reserves the parent and Root Node Note path during %s", async (action) => {
    for (const parent of ["", "Parent"]) {
      const fake = new FakeObsidian();
      if (parent !== "") fake.addFolder(parent);
      const name = parent === "" ? "VAULT.md" : "PARENT.MD";
      const path = parent === "" ? name : `${parent}/${name}`;
      const leaf = fake.addFile(`${path}.md`, "keep");
      const nodes = service(fake);
      await expect(action === "create" ? nodes.createNode(parent, name) : nodes.convertLeafNote(leaf))
        .rejects.toThrow(/required for a Node Note/u);
      expect(fake.requireFile(`${path}.md`)).toBe(leaf);
      expect(fake.files.has(path)).toBe(false);
      expect(fake.renames).toEqual([]);
    }
  });

  it("converts and adopts leaf notes with link-safe renames", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const leaf = fake.addFile("Leaf.md", "body");
    const nodes = service(fake);
    expect((await nodes.convertLeafNote(leaf)).path).toBe("Leaf/Leaf.md");
    const folder = fake.addFolder("Adopt");
    const candidate = fake.addFile("Adopt/candidate.md", "candidate");
    expect((await nodes.useAsNodeNote(folder, candidate)).path).toBe("Adopt/Adopt.md");
  });

  it("refuses menu reordering across a hidden adjacent sibling", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md", "---\nfolder-nodes:\n  - order=manual\n---\n", { "folder-nodes": ["order=manual"] });
    const a = fake.addFolder("A");
    fake.addFile("A/A.md", "---\nfolder-nodes:\n  - rank=1024\n---\n", { "folder-nodes": ["rank=1024"] });
    fake.addFolder("Hidden");
    fake.addFile("Hidden/Hidden.md", "---\nfolder-nodes:\n  - rank=2048\n  - hidden=true\n---\n", {
      "folder-nodes": ["rank=2048", "hidden=true"],
    });
    fake.addFolder("B");
    fake.addFile("B/B.md", "---\nfolder-nodes:\n  - rank=3072\n---\n", { "folder-nodes": ["rank=3072"] });
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.hiddenNodesEnabled = true;
    const nodes = new NodeService(fake.app, () => settings);

    expect(nodes.canReorder(a, 1)).toBe(false);
    await nodes.reorder(a, 1);

    expect(nodes.children("").map(({ childPath }) => childPath)).toEqual(["A", "Hidden", "B"]);
    expect(fake.frontmatters.get("A/A.md")?.["folder-nodes"]).toEqual(["rank=1024"]);
  });

  it("moves and reorders nodes with transactional structural metadata", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Parent");
    fake.addFile("Parent/Parent.md");
    const a = fake.addFolder("A");
    fake.addFile("A/A.md");
    fake.addFolder("B");
    fake.addFile("B/B.md");
    const c = fake.addFolder("C");
    fake.addFile("C/C.md");
    const nodes = service(fake);
    expect((await nodes.moveNode(a, "Parent")).path).toBe("Parent/A");
    expect(nodes.sortMode("Parent")).toBe("natural");
    expect(fake.frontmatters.get("Parent/Parent.md")?.["folder-nodes"]).toBeUndefined();
    await nodes.setChildOrderMode("", "manual");
    await nodes.reorder(c, -1);
    expect(nodes.sortMode("")).toBe("manual");
    expect(nodes.children("")[0]?.childPath).toBe("C");
  });

  it("refuses a move when the destination parent note is open in two editors", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const parent = fake.addFolder("Parent $&");
    const note = fake.addFile("Parent $&/Parent $&.md");
    const child = fake.addFolder("Child");
    fake.addFile("Child/Child.md");
    const nodes = service(fake);
    await nodes.setChildOrderMode(parent.path, "manual");
    const before = new Map(fake.contents);
    const tabs = [markdownEditorLeaf(note, before.get(note.path)!), markdownEditorLeaf(note, before.get(note.path)!)];
    fake.app.workspace.getLeavesOfType = vi.fn(() => tabs.map((tab) => tab.leaf) as never);
    await expect(nodes.moveNode(child, parent.path)).rejects.toMatchObject({
      code: "structural_note_multiple_editors", values: { path: note.path },
    });
    expect(fake.contents).toEqual(before);
    expect(fake.files.get("Child")).toBe(child);
    for (const tab of tabs) expect(tab.requestSave).not.toHaveBeenCalled();
  });

  it("does not change sorting mode for a structural move into a natural parent", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Parent");
    fake.addFile("Parent/Parent.md");
    const child = fake.addFolder("Child");
    fake.addFile("Child/Child.md", "", { "folder-nodes": ["rank=4096"] });
    const nodes = service(fake);

    await nodes.moveNode(child, "Parent");

    expect(child.path).toBe("Parent/Child");
    expect(nodes.sortMode("Parent")).toBe("natural");
    expect(fake.frontmatters.get("Parent/Parent.md")?.["folder-nodes"]).toBeUndefined();
  });

  it("requires an explicit manual mode before exact placement", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const a = fake.addFolder("A");
    fake.addFile("A/A.md");
    const b = fake.addFolder("B");
    fake.addFile("B/B.md");
    const nodes = service(fake);
    const gap = { parentPath: "", previousSiblingPath: null, nextSiblingPath: "A" };

    expect(nodes.previewPlacement("B", { kind: "insert", gap }).kind).toBe("blocked");
    await nodes.setChildOrderMode("", "manual");
    expect(nodes.previewPlacement("B", { kind: "insert", gap }).kind).toBe("ready");
    await nodes.placeNode(b, { kind: "insert", gap });
    expect(nodes.children("").map(({ childPath }) => childPath).slice(0, 2)).toEqual(["B", "A"]);
    expect(nodes.canReorder(a, -1)).toBe(true);
  });

  it("treats moving into the current parent as a true no-op", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const child = fake.addFolder("Child");
    fake.addFile("Child/Child.md");
    const rename = fake.app.fileManager.renameFile;
    const nodes = service(fake);

    expect(nodes.previewPlacement("Child", { kind: "move-into", parentPath: "" })).toEqual({ kind: "noop" });
    await nodes.moveNode(child, "");
    expect(fake.app.fileManager.renameFile).toBe(rename);
    expect(nodes.sortMode("")).toBe("natural");
  });

  it("merges a concurrent closed-file edit into structural metadata", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Parent");
    fake.addFile("Parent/Parent.md", "---\ntitle: Parent\n---\nBody", { title: "Parent" });
    fake.addFolder("Child");
    fake.addFile("Child/Child.md", "# Child");
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    let injected = false;
    fake.app.vault.process = async (file, update) => {
      if (!injected && file.path === "Parent/Parent.md") {
        injected = true;
        fake.contents.set(file.path, "---\ntitle: Parent\n---\nBody\nExternal edit");
      }
      return originalProcess(file, update);
    };

    await service(fake).setChildOrderMode("Parent", "manual");

    expect(fake.contents.get("Parent/Parent.md")).toContain("External edit");
    expect(fake.contents.get("Parent/Parent.md")).toContain(
      "folder-nodes:\n  - order=manual",
    );
  });

  it("updates an unsaved Markdown editor instead of stale Vault content", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Parent");
    const parentNote = fake.addFile(
      "Parent/Parent.md",
      "---\ntitle: Parent\n---\nStale disk body",
      { title: "Parent" },
    );
    fake.addFolder("Child");
    fake.addFile("Child/Child.md", "# Child");
    let editorContent = "---\ntitle: Parent\n---\nUnsaved editor body";
    const editor = {
      getValue: vi.fn(() => editorContent),
      offsetToPos: vi.fn((offset: number) => ({ line: 0, ch: offset })),
      transaction: vi.fn((transaction: { changes: Array<{ text: string }> }) => {
        editorContent = transaction.changes[0]?.text ?? editorContent;
      }),
    };
    const requestSave = vi.fn();
    const leaf = {
      view: { editor, file: parentNote, requestSave },
    };
    fake.app.workspace.getLeavesOfType = vi.fn(() => [leaf] as never);

    await service(fake).setChildOrderMode("Parent", "manual");

    expect(editorContent).toContain("Unsaved editor body");
    expect(editorContent).toContain("folder-nodes:\n  - order=manual");
    expect(fake.contents.get("Parent/Parent.md")).not.toContain(
      "folder-nodes:",
    );
    expect(requestSave).toHaveBeenCalledOnce();
  });

  it.each(["transaction rejects after applying", "save rejects", "transaction is a no-op", "concurrent editor change"] as const)(
    "retains the editor recovery receipt when %s", async (fault) => {
      const fake = new FakeObsidian();
      fake.addFolder("Parent");
      const saved = "# Saved body";
      const unsaved = "# Unsaved body";
      const note = fake.addFile("Parent/Parent.md", saved);
      const open = markdownEditorLeaf(note, unsaved);
      fake.app.workspace.getLeavesOfType = () => [open.leaf] as never;
      const process = vi.spyOn(fake.app.vault, "process");
      const transaction = open.leaf.view.editor.transaction;
      const apply = transaction.getMockImplementation()!;
      if (fault === "save rejects") {
        open.requestSave.mockImplementationOnce(() => { throw new Error("save acknowledgement failed"); });
      } else {
        transaction.mockImplementationOnce((change) => {
          if (fault === "transaction is a no-op") return;
          apply(change);
          if (fault === "concurrent editor change") open.setValue("# A later user edit");
          throw new Error("transaction acknowledgement failed");
        });
      }

      const change = service(fake).setChildOrderMode("Parent", "manual");
      if (fault === "concurrent editor change") {
        await expect(change).rejects.toThrow("rollback was incomplete");
        expect(open.value()).toBe("# A later user edit");
        expect(transaction).toHaveBeenCalledOnce();
      } else {
        await expect(change).rejects.toThrow(fault === "transaction is a no-op"
          ? "Markdown editor did not accept" : "acknowledgement failed");
        expect(open.value()).toBe(unsaved);
        expect(transaction).toHaveBeenCalledTimes(fault === "transaction is a no-op" ? 1 : 2);
      }
      expect(fake.contents.get(note.path)).toBe(saved);
      expect(process).not.toHaveBeenCalled();
      expect(fake.modifyListeners.size).toBe(0);
    },
  );

  it.each(["synchronized", "awaiting-reload", "unsaved", "mode-switch"] as const)("guards a %s Reading pane while changing ordering", async (scenario) => {
    const fake = new FakeObsidian();
    fake.addFolder("Parent");
    const source = "# Current document";
    const note = fake.addFile("Parent/Parent.md", source);
    const open = markdownEditorLeaf(note, "# Retired editor");
    let mode = "preview";
    let displayed = source;
    const refresh = vi.fn((text: string) => { displayed = text; });
    Object.assign(open.leaf.view, {
      getMode: () => mode,
      getViewData: () => scenario === "unsaved" ? source + " unsaved" : scenario === "awaiting-reload" ? displayed : fake.contents.get(note.path),
      setViewData: refresh,
    });
    fake.app.workspace.getLeavesOfType = () => [open.leaf] as never;
    const process = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = (file, update) => {
      if (scenario === "mode-switch") mode = "source";
      return process(file, update);
    };
    const change = service(fake).setChildOrderMode("Parent", "manual");
    if (scenario === "synchronized" || scenario === "awaiting-reload") {
      await change;
      expect(fake.contents.get(note.path)).toContain(source);
      expect(fake.contents.get(note.path)).toContain("order=manual");
    } else {
      await expect(change).rejects.toThrow();
      expect(fake.contents.get(note.path)).toBe(source);
    }
    expect(refresh).toHaveBeenCalledTimes(scenario === "awaiting-reload" ? 1 : 0);
    if (scenario === "awaiting-reload") expect(displayed).toBe(fake.contents.get(note.path));
    expect(open.leaf.view.editor.transaction).not.toHaveBeenCalled();
    expect(open.requestSave).not.toHaveBeenCalled();
  });

  it.each([false, true])("keeps Reading refresh separate from committed rank writes (later failure: %s)", async (failRankWrite) => {
    const fake = new FakeObsidian();
    fake.addFolder("Parent");
    fake.addFolder("Parent/Child");
    const source = "---\nother: parent\n---\n# Current parent document";
    const childSource = "---\nother: child\n---\n# Current child document";
    const note = fake.addFile("Parent/Parent.md", source);
    const child = fake.addFile("Parent/Child/Child.md", childSource);
    const open = markdownEditorLeaf(note, "# Retired editor");
    Object.assign(open.leaf.view, {
      getMode: () => "preview",
      getViewData: () => source,
      setViewData: vi.fn(() => { throw new Error("Reading render failed"); }),
    });
    fake.app.workspace.getLeavesOfType = () => [open.leaf] as never;
    const process = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = (file, update) => {
      if (failRankWrite && file === child) throw new Error("Rank write failed");
      return process(file, update);
    };
    const change = service(fake).setChildOrderMode("Parent", "manual");
    if (failRankWrite) {
      await expect(change).rejects.toThrow("Rank write failed");
      expect(fake.contents.get(note.path)).toBe(source);
      expect(fake.contents.get(child.path)).toBe(childSource);
    } else {
      await change;
      expectFrontmatterPropertyChanges(source, fake.contents.get(note.path)!, { "folder-nodes": ["order=manual"] });
      expectFrontmatterPropertyChanges(childSource, fake.contents.get(child.path)!, { "folder-nodes": ["rank=1024"] });
    }
    expect(open.leaf.view.editor.transaction).not.toHaveBeenCalled();
    expect(open.requestSave).not.toHaveBeenCalled();
  });

  it("rejects a replacement Reading view even if the leaf and editor are reused", async () => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Folder");
    const source = "# Current document";
    const note = fake.addFile("Folder/Folder.md", source);
    const open = markdownEditorLeaf(note, "# Retired editor");
    Object.assign(open.leaf.view, { getMode: () => "preview", getViewData: () => source });
    fake.app.workspace.getLeavesOfType = () => [open.leaf] as never;
    const process = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = (file, update) => {
      open.leaf.view = { ...open.leaf.view };
      return process(file, update);
    };
    await expect(service(fake).setNodeHidden(folder, true)).rejects.toThrow();
    expect(fake.contents.get(note.path)).toBe(source);
  });

  it("rejects a same-path file replacement before structural metadata commit", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Parent");
    fake.addFile("Parent/Parent.md", "---\ntitle: Parent\n---\nOriginal", { title: "Parent" });
    fake.addFolder("Child");
    fake.addFile("Child/Child.md", "# Child");
    const originalProcess = fake.app.vault.process.bind(fake.app.vault);
    fake.app.vault.process = async (file, update) => {
      if (file.path === "Parent/Parent.md") {
        fake.remove(file.path);
        fake.addFile("Parent/Parent.md", "---\ntitle: Replacement\n---\nExternal", {
          title: "Replacement",
        });
      }
      return originalProcess(file, update);
    };

    await expect(service(fake).setChildOrderMode("Parent", "manual"))
      .rejects.toThrow("identity changed");
    expect(fake.contents.get("Parent/Parent.md")).toContain("External");
    expect(fake.files.has("Child")).toBe(true);
  });

  it("never rolls back a moved folder through a same-path replacement", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Parent");
    fake.addFile("Parent/Parent.md", "---\nfolderNodeChildrenSort: manual\n---\n");
    const child = fake.addFolder("Child");
    fake.addFile("Child/Child.md", "---\nfolderNodeSiblingRank: 1024\n---\n# Original child");
    const originalRename = fake.app.fileManager.renameFile.bind(fake.app.fileManager);
    fake.app.fileManager.renameFile = async (entry, nextPath) => {
      await originalRename(entry, nextPath);
      if (entry === child && nextPath === "Parent/Child") {
        fake.remove(nextPath);
        fake.addFolder(nextPath);
        fake.addFile("Parent/Child/Child.md", "# Replacement child");
      }
    };

    await expect(service(fake).moveNode(child, "Parent"))
      .rejects.toThrow("rollback was incomplete");
    expect(fake.contents.get("Parent/Child/Child.md")).toBe("# Replacement child");
    expect(fake.files.has("Child")).toBe(false);
  });

  it.each(["late rename rejection", "discarded inverse rename", "late inverse rejection", "occupied source"] as const)("compensates a placement after %s", async (failure) => {
    const fake = new FakeObsidian();
    fake.addFolder("Origin");
    const source = fake.addFolder("Origin/Node");
    const note = fake.addFile("Origin/Node/Node.md", "node");
    fake.addFolder("Target");
    const targetNote = fake.addFile("Target/Target.md", "target");
    const rename = fake.app.fileManager.renameFile.bind(fake.app.fileManager);
    vi.spyOn(fake.app.fileManager, "renameFile").mockImplementation(async (entry, path) => {
      if (path === "Origin/Node" && failure === "discarded inverse rename") return;
      await rename(entry, path);
      if (path === "Origin/Node" && failure === "late inverse rejection") throw new Error("inverse acknowledgement failed");
      if (path === "Target/Node") {
        if (failure === "late rename rejection") throw new Error("rename acknowledgement failed");
        if (failure === "occupied source") {
          fake.addFolder("Origin/Node");
          fake.addFile("Origin/Node/Node.md", "replacement");
          throw new Error("rename acknowledgement failed");
        }
        fake.remove(targetNote.path);
        fake.addFile(targetNote.path, "replacement");
      }
    });

    const move = service(fake).moveNode(source, "Target");
    if (failure === "late rename rejection" || failure === "late inverse rejection") {
      await expect(move).rejects.toThrow(failure === "late rename rejection" ? "rename acknowledgement failed" : targetNote.path);
      expect(fake.requireFile("Origin/Node/Node.md")).toBe(note);
      expect(fake.files.has("Target/Node")).toBe(false);
    } else {
      await expect(move).rejects.toThrow("rollback was incomplete");
      expect(fake.requireFile("Target/Node/Node.md")).toBe(note);
      if (failure === "occupied source") expect(fake.contents.get("Origin/Node/Node.md")).toBe("replacement");
    }
  });

  it.each(["late rank rejection", "discarded rank", "discarded inverse rank", "late inverse rejection"] as const)("verifies placement rank writes after %s", async (failure) => {
    const fake = new FakeObsidian();
    fake.addFolder("Origin");
    const source = fake.addFolder("Origin/Node");
    const before = "node";
    const note = fake.addFile("Origin/Node/Node.md", before);
    fake.addFolder("Target");
    fake.addFile("Target/Target.md", "---\nfolder-nodes:\n  - order=manual\n---\n");
    const process = fake.app.vault.process.bind(fake.app.vault);
    let writes = 0;
    vi.spyOn(fake.app.vault, "process").mockImplementation(async (file, update) => {
      if (file === note) {
        writes += 1;
        if ((writes === 1 && failure === "discarded rank") || (writes === 2 && failure === "discarded inverse rank")) {
          return update(fake.contents.get(file.path)!);
        }
      }
      const result = await process(file, update);
      if (file === note && writes === 1 && failure === "late rank rejection") throw new Error("rank acknowledgement failed");
      if (file === note && writes === 2 && failure === "late inverse rejection") throw new Error("inverse acknowledgement failed");
      return result;
    });
    if (failure === "discarded inverse rank" || failure === "late inverse rejection") fake.failNext("rename", new Error("rename failed"));

    const move = service(fake).moveNode(source, "Target");
    if (failure === "discarded inverse rank") {
      await expect(move).rejects.toThrow("rollback was incomplete");
      expect(fake.contents.get(note.path)).toContain("rank=1024");
    } else {
      const errors = {
        "late rank rejection": "rank acknowledgement failed",
        "discarded rank": "Vault did not persist the note update",
        "late inverse rejection": "rename failed",
      };
      await expect(move).rejects.toThrow(errors[failure]);
      expect(fake.contents.get(note.path)).toBe(before);
    }
    expect(fake.requireFile("Origin/Node/Node.md")).toBe(note);
    expect(fake.files.has("Target/Node")).toBe(false);
  });

  it.each(["file", "folder"] as const)("rejects a stale %s deletion after confirmation or while queued", async (kind) => {
    for (const timing of ["confirmed", "queued"] as const) {
      for (const change of ["rename", "replace", "remove"] as const) {
        const fake = new FakeObsidian();
        const entry = kind === "file" ? fake.addFile("A.md", "keep") : fake.addFolder("A");
        const originalPath = entry.path;
        const nodes = service(fake);
        const remove = () => kind === "file"
          ? nodes.deleteFile(fake.requireFile(entry.path), originalPath)
          : nodes.deleteNode(fake.requireFolder(entry.path), originalPath);
        // Bind the original object independently of the live registry.
        const boundRemove = () => kind === "file"
          ? nodes.deleteFile(entry as ReturnType<FakeObsidian["requireFile"]>, originalPath)
          : nodes.deleteNode(entry as ReturnType<FakeObsidian["requireFolder"]>, originalPath);
        const pending = timing === "queued" ? remove() : null;
        if (change === "rename") await fake.rename(entry, kind === "file" ? "B.md" : "B");
        if (change === "replace") fake.files.set(originalPath, Object.assign(Object.create(Object.getPrototypeOf(entry)), entry));
        if (change === "remove") fake.files.delete(originalPath);
        await expect(pending ?? boundRemove()).rejects.toThrow("identity changed");
        expect(fake.trashed).toEqual([]);
        nodes.dispose();
      }
    }
  });

  it("moves and deletes a Node Note without deleting its containing folder", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const folder = fake.addFolder("A");
    const canonical = fake.addFile("A/A.md");
    const ordinary = fake.addFile("A/data.pdf", "data");
    const nodes = service(fake);
    await nodes.moveFile(ordinary, "");
    await nodes.renameFile(fake.requireFile("data.pdf"), "renamed.pdf");
    await nodes.deleteFile(fake.requireFile("renamed.pdf"));
    expect(fake.files.has("renamed.pdf")).toBe(false);
    await nodes.moveFile(canonical, "");
    expect(fake.files.has("A/A.md")).toBe(false);
    expect(fake.requireFile("A.md")).toBe(canonical);
    await nodes.deleteFile(canonical);
    expect(fake.files.has("A.md")).toBe(false);
    expect(fake.requireFolder("A")).toBe(folder);
    await nodes.deleteNode(folder);
    expect(fake.files.has("A")).toBe(false);
  });

  it("merges compatible properties and content before trashing the source", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile(
      "Source/Source.md",
      "---\nnested: {\"b\":2,\"a\":1}\nsourceOnly: copied\nposition: manager\n---\nsource body",
      { nested: { b: 2, a: 1 }, sourceOnly: "copied", position: "manager" },
    );
    fake.addFile("Source/asset.bin", "asset");
    const target = fake.addFolder("Target");
    fake.addFile(
      "Target/Target.md",
      "---\nnested: {\"a\":1,\"b\":2}\n---\ntarget body",
      { nested: { a: 1, b: 2 } },
    );
    await service(fake).mergeNode(source, target);
    expect(fake.requireFile("Target/asset.bin")).toBeDefined();
    expect(parseYaml((fake.contents.get("Target/Target.md") ?? "").split("---")[1] ?? ""))
      .toMatchObject({ position: "manager", sourceOnly: "copied" });
    expect(fake.contents.get("Target/Target.md")).toContain("Merged from Source");
    expect(fake.files.has("Source")).toBe(false);
  });

  it.each(["\n", "\r\n", "\r"])("changes only the hidden entry with %j metadata and mixed body endings", async (eol) => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Node");
    const body = "一\r\ntwo\rthree\nlast";
    const initial = ["\uFEFF---", "title: keep", "folder-nodes:", "  - hidden=true",
      "  - rank=10", "---"].join(eol) + eol + body;
    const file = fake.addFile("Node/Node.md", initial);
    await service(fake).setNodeHidden(folder, false);
    expect(fake.contents.get(file.path)).toBe(initial.replace("  - hidden=true" + eol, ""));
  });

  it("unhides one node without moving commented list entries into a neighboring property", async () => {
    const fake = new FakeObsidian();
    const folder = fake.addFolder("Node");
    const source = ["---", "tags:", "  - personal", "folder-nodes:", "  - hidden=true",
      "# sorting", "  - rank=10", "# future setting", "  - 'future=value' # keep this spelling",
      "# following property", "description: example", "---", "Body"].join("\r\n");
    const file = fake.addFile("Node/Node.md", source);
    await service(fake).setNodeHidden(folder, false);
    const updated = fake.contents.get(file.path)!;
    expectFrontmatterPropertyChanges(source, updated, { "folder-nodes": ["rank=10", "future=value"] });
    expect(updated).toBe(source.replace("  - hidden=true\r\n", ""));
  });

  it("does not copy hidden state while merging nodes", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile(
      "Source/Source.md",
      "---\nfolderNodeHidden: true\n---\nsource body",
      { folderNodeHidden: true },
    );
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body", {});

    await service(fake).mergeNode(source, target);

    expect(fake.frontmatters.get("Target/Target.md")).not.toHaveProperty("folderNodeHidden");
  });

  it.each([
    ["source", "inline"], ["child", "inline"],
    ["source", "reference"], ["child", "reference"],
    ["source", "quoted-reference"], ["child", "quoted-reference"],
    ["source", "list-reference"], ["child", "list-reference"],
    ["source", "nested-list-reference"], ["child", "wrapped-list-reference"],
    ["source", "entity"], ["child", "entity"],
    ["source", "html-decimal"], ["child", "html-decimal"],
    ["source", "html-named"], ["child", "html-named"],
    ["source", "html-image"], ["child", "html-image"],
  ])("refuses %s %s links that would change meaning before moving anything", async (which, syntax) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const reference = fake.addFile("Reference.md", "the original reference");
    const source = fake.addFolder("Source");
    const link = (path: string) => {
      if (syntax === "nested-list-reference") return `[open][ref]\n\n- - - example\n\n      [ref]: ${path}`;
      if (syntax === "wrapped-list-reference") return `[open][my ref]\n\n- [my\n  ref]: ${path}`;
      if (syntax === "list-reference") return `[open][ref]\n\n- [ref]: ${path}`;
      if (syntax === "quoted-reference") return `> [open][ref]\n>\n> [ref]: ${path}`;
      if (syntax === "entity") return `[ref](${path.replaceAll(".", "&#46;")})`;
      if (syntax === "html-decimal") return `<a href="${path.replaceAll(".", "&#46;")}">ref</a>`;
      if (syntax === "html-named") return `<a href="${path.replaceAll("/", "&sol;")}">ref</a>`;
      if (syntax === "html-image") return `<img src="${path.replaceAll(".", "&#x2e")}">`;
      return syntax === "inline" ? `[ref](${path})` : `[ref]\n\n[ref]:\n  ${path}`;
    };
    const sourceText = which === "source" ? link("../Reference.md") : "source body";
    fake.addFile("Source/Source.md", sourceText);
    fake.addFolder("Source/Sub");
    const childText = which === "child" ? link("../../Reference.md") : "child body";
    fake.addFile("Source/Sub/Child.md", childText);
    fake.addFolder("Deep");
    const differentReference = fake.addFile("Deep/Reference.md", "a different reference");
    const target = fake.addFolder("Deep/B");
    fake.addFile("Deep/B/B.md", "target body");
    fake.app.metadataCache.getFirstLinkpathDest = (_path, from) => from.startsWith("Source/") ? reference : differentReference;
    await expect(service(fake).mergeNode(source, target)).rejects.toThrow(syntax.startsWith("html-") ? "relative HTML link" : syntax === "entity" ? "entity-encoded" : syntax === "inline" ? "change a Markdown link target" : "reference definition");
    expect(fake.renames).toEqual([]);
    expect(fake.trashed).toEqual([]);
    expect(fake.contents.get("Source/Source.md")).toBe(sourceText);
    expect(fake.contents.get("Source/Sub/Child.md")).toBe(childText);
    expect(fake.contents.get("Deep/B/B.md")).toBe("target body");
  });

  it.each(["unload", "source-open", "target-open", "source-replace", "target-replace", "new-source-child"])(
    "revalidates the commit boundary after the final descendant read: %s", async (change) => {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      const source = fake.addFolder("Source");
      const sourceNote = fake.addFile("Source/Source.md", "source body");
      fake.addFolder("Source/Sub");
      const child = fake.addFile("Source/Sub/Child.md", "child body");
      const target = fake.addFolder("Target");
      const targetNote = fake.addFile("Target/Target.md", "target body");
      const nodes = service(fake);
      const read = fake.app.vault.read.bind(fake.app.vault);
      let triggered = false;
      fake.app.vault.read = async (file) => {
        const content = await read(file);
        if (file === child && file.path === "Target/Sub/Child.md" && !triggered) {
          triggered = true;
          if (change === "unload") nodes.dispose();
          if (change === "source-open" || change === "target-open") {
            const note = change === "source-open" ? sourceNote : targetNote;
            const editor = markdownEditorLeaf(note, "unsaved user edit");
            fake.app.workspace.getLeavesOfType = vi.fn(() => [editor.leaf] as never);
          }
          if (change === "source-replace" || change === "target-replace") {
            const note = change === "source-replace" ? sourceNote : targetNote;
            fake.remove(note.path);
            fake.addFile(note.path, "external replacement");
          }
          if (change === "new-source-child") fake.addFile("Source/new.md", "new user content");
        }
        return content;
      };
      await expect(nodes.mergeNode(source, target)).rejects.toThrow();
      expect(triggered).toBe(true);
      expect(fake.trashed).toEqual([]);
      expect(fake.requireFolder("Source")).toBe(source);
      expect(fake.requireFile("Source/Sub/Child.md")).toBe(child);
      if (change === "source-replace") expect(fake.contents.get("Source/Source.md")).toBe("external replacement");
      if (change === "target-replace") expect(fake.contents.get("Target/Target.md")).toBe("external replacement");
      if (change === "new-source-child") expect(fake.contents.get("Source/new.md")).toBe("new user content");
      expect(fake.modifyListeners.size).toBe(0);
    },
  );

  it("preserves relative link meaning when an attached child moves with the source", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "See [asset](asset.bin)");
    const attachment = fake.addFile("Source/asset.bin", "attachment");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target");
    fake.app.metadataCache.getFirstLinkpathDest = (_path, from) => {
      const expected = from.startsWith("Source/") ? "Source/asset.bin" : "Target/asset.bin";
      return attachment.path === expected ? attachment : null;
    };
    await service(fake).mergeNode(source, target);
    expect(fake.requireFile("Target/asset.bin")).toBeDefined();
    expect(fake.contents.get("Target/Target.md")).toContain("See [asset](asset.bin)");
    expect(fake.files.has("Source")).toBe(false);
  });

  it.each(["edit", "open", "replace"])("preserves an earlier descendant changed during a later final read: %s", async (change) => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "source body");
    const first = fake.addFile("Source/first.md", "first body");
    const second = fake.addFile("Source/second.md", "second body");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "target body");
    const read = fake.app.vault.read.bind(fake.app.vault);
    let triggered = false;
    fake.app.vault.read = async (file) => {
      const content = await read(file);
      if (file === second && file.path === "Target/second.md" && !triggered) {
        triggered = true;
        if (change === "edit") await fake.app.vault.modify(first, "external descendant edit");
        if (change === "open") {
          const editor = markdownEditorLeaf(first, "unsaved descendant edit");
          fake.app.workspace.getLeavesOfType = vi.fn(() => [editor.leaf] as never);
        }
        if (change === "replace") {
          fake.remove(first.path);
          fake.addFile(first.path, "external replacement");
        }
      }
      return content;
    };
    await expect(service(fake).mergeNode(source, target)).rejects.toThrow();
    expect(triggered).toBe(true);
    expect(fake.trashed).toEqual([]);
    expect(fake.requireFolder("Source")).toBe(source);
    expect(fake.contents.get("Target/Target.md")).toBe("target body");
    if (change === "edit") expect(fake.contents.get("Source/first.md")).toBe("external descendant edit");
    if (change === "replace") expect(fake.contents.get("Target/first.md")).toBe("external replacement");
    expect(fake.modifyListeners.size).toBe(0);
  });

  it("blocks merge property and path conflicts before writing", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "---\nstatus: source\n---\n", { status: "source" });
    fake.addFile("Source/same.bin");
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "---\nstatus: target\n---\n", { status: "target" });
    fake.addFile("Target/same.bin");
    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("Path already exists");
    fake.remove("Target/same.bin");
    await expect(service(fake).mergeNode(source, target)).rejects.toThrow("property conflict");
    expect(fake.requireFolder("Source")).toBeDefined();
  });

  it("commits a current migration preview and validates the result", async () => {
    const fake = new FakeObsidian();
    fake.addFolder("Folder");
    fake.addFile("Leaf.md", "leaf");
    const nodes = service(fake);
    const preview = await nodes.scanAsync();
    const progress: number[] = [];
    await nodes.migrate(preview, (completed) => progress.push(completed));
    expect(fake.requireFile("Vault.md")).toBeDefined();
    expect(fake.requireFile("Folder/Folder.md")).toBeDefined();
    expect(fake.requireFile("Leaf/Leaf.md")).toBeDefined();
    expect(progress.at(-1)).toBe(preview.leafMoves.length + preview.missingNodeNotes.length);
  });

  it("keeps a natively moved folder subtree and its notes unchanged", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const ignored = fake.addFolder("_Archive");
    fake.addFolder("_Archive/Child");
    fake.addFile("_Archive/loose.md", "loose");
    await fake.rename(ignored, "Archive");
    await service(fake).reconcileRenamed(fake.requireFolder("Archive"), "_Archive");
    expect(fake.files.has("Archive/Archive.md")).toBe(false);
    expect(fake.files.has("Archive/Child/Child.md")).toBe(false);
    expect(fake.requireFile("Archive/loose.md")).toBeDefined();
  });

  it("assigns target-relative ranks to child nodes moved by merge into a manual parent", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "---\nfolder-nodes:\n  - order=manual\n---\n", { "folder-nodes": ["order=manual"] });
    fake.addFolder("Source/First");
    fake.addFile("Source/First/First.md", "---\nfolder-nodes:\n  - rank=1024\n---\n", { "folder-nodes": ["rank=1024"] });
    fake.addFolder("Source/Second");
    fake.addFile("Source/Second/Second.md", "---\nfolder-nodes:\n  - rank=2048\n---\n", { "folder-nodes": ["rank=2048"] });
    const target = fake.addFolder("Target");
    fake.addFile("Target/Target.md", "---\nfolder-nodes:\n  - order=manual\n---\n", { "folder-nodes": ["order=manual"] });
    fake.addFolder("Target/Existing");
    fake.addFile("Target/Existing/Existing.md", "---\nfolder-nodes:\n  - rank=1024\n---\n", { "folder-nodes": ["rank=1024"] });

    const nodes = service(fake);
    await nodes.mergeNode(source, target);

    expect(nodes.children("Target").map(({ childPath }) => childPath)).toEqual([
      "Target/Existing",
      "Target/First",
      "Target/Second",
    ]);
    expect(fake.frontmatters.get("Target/Existing/Existing.md")?.["folder-nodes"]).toEqual(["rank=1024"]);
    expect(fake.frontmatters.get("Target/First/First.md")?.["folder-nodes"]).toEqual(["rank=2048"]);
    expect(fake.frontmatters.get("Target/Second/Second.md")?.["folder-nodes"]).toEqual(["rank=3072"]);
  });

  it("stops a merge when a Reading pane still shows an earlier version of a sibling rank", async () => {
    const fake = new FakeObsidian();
    const source = fake.addFolder("Source");
    fake.addFile("Source/Source.md", "Source body");
    const moving = fake.addFolder("Source/Child");
    const child = fake.addFile("Source/Child/Child.md", "Child body");
    const target = fake.addFolder("Target");
    const targetSource = "---\nfolder-nodes:\n  - order=manual\n---\nTarget body";
    const targetNote = fake.addFile("Target/Target.md", targetSource);
    fake.addFolder("Target/Existing");
    const displayed = "---\nfolder-nodes:\n  - rank=1024\n---\nExisting body";
    const existing = fake.addFile("Target/Existing/Existing.md", displayed);
    const open = markdownEditorLeaf(existing, "# Retired editor");
    Object.assign(open.leaf.view, { getMode: () => "preview", getViewData: () => displayed });
    fake.app.workspace.getLeavesOfType = () => [open.leaf] as never;
    const renameFile = fake.app.fileManager.renameFile.bind(fake.app.fileManager);
    const replaced = displayed.replace("rank=1024", "rank=4096");
    fake.app.fileManager.renameFile = async (file, nextPath) => {
      await renameFile(file, nextPath);
      if (file === moving && nextPath === "Target/Child") await fake.app.vault.modify(existing, replaced);
    };
    await expect(service(fake).mergeNode(source, target)).rejects.toThrow(`Merge rank source changed: ${existing.path}`);
    expect(child.path).toBe("Source/Child/Child.md");
    expect(fake.contents.get(child.path)).toBe("Child body");
    expect(fake.contents.get(targetNote.path)).toBe(targetSource);
    expect(fake.contents.get(existing.path)).toBe(replaced);
    expect(fake.trashed).toEqual([]);
  });

  it("assigns a fresh target-parent rank after a native cross-parent node move", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    fake.addFolder("Parent");
    fake.addFile("Parent/Parent.md", "---\nfolderNodeChildrenSort: manual\n---\n");
    fake.addFolder("Parent/Existing");
    fake.addFile("Parent/Existing/Existing.md", "---\nfolderNodeSiblingRank: 4096\n---\n");
    const child = fake.addFolder("Child");
    fake.addFile("Child/Child.md", "---\nfolderNodeSiblingRank: 4096\n---\n");
    await fake.rename(child, "Parent/Child");

    await service(fake).reconcileRenamed(fake.requireFolder("Parent/Child"), "Child");

    expect(fake.frontmatters.get("Parent/Child/Child.md")?.["folder-nodes"]).toEqual(["rank=5120"]);
    expect(service(fake).children("Parent").map(({ childPath }) => childPath)).toEqual([
      "Parent/Existing",
      "Parent/Child",
    ]);
  });

  it.each([["Work", "work"], ["Café", "Cafe\u0301"]])(
    "assigns a trailing rank when native moves cross distinct parents %s and %s", async (sourceParent, targetParent) => {
      const fake = new FakeObsidian();
      fake.addFile("Vault.md");
      fake.addFolder(sourceParent);
      fake.addFolder(targetParent);
      fake.addFile(`${targetParent}/${targetParent}.md`, "---\nfolderNodeChildrenSort: manual\n---\n");
      fake.addFolder(`${targetParent}/Existing`);
      fake.addFile(`${targetParent}/Existing/Existing.md`, "---\nfolderNodeSiblingRank: 4096\n---\n");
      const child = fake.addFolder(`${sourceParent}/Child`);
      const oldPath = child.path;
      const note = fake.addFile(`${child.path}/Child.md`, "---\nfolderNodeSiblingRank: 1024\n---\n");
      await fake.rename(child, `${targetParent}/Child`);

      const nodes = service(fake);
      await nodes.reconcileRenamed(child, oldPath);
      expect(fake.frontmatters.get(note.path)?.["folder-nodes"]).toEqual(["rank=5120"]);
      expect(nodes.children(targetParent).map(({ childPath }) => childPath)).toEqual([`${targetParent}/Existing`, child.path]);
    },
  );

  it("keeps a child's rank when its parent is renamed with different casing", async () => {
    const fake = new FakeObsidian();
    const parent = fake.addFolder("Work");
    fake.addFile("Work/Work.md", "---\nfolderNodeChildrenSort: manual\n---\n");
    const child = fake.addFolder("Work/Child");
    const note = fake.addFile("Work/Child/Child.md", "---\nfolderNodeSiblingRank: 1024\n---\n");
    const original = fake.contents.get(note.path);
    await fake.rename(parent, "work");

    const nodes = service(fake);
    await nodes.reconcileRenamed(child, "Work/Child");
    expect(fake.contents.get(note.path)).toBe(original);
  });

  it("renames an existing Node Note but leaves an incomplete folder note-free", async () => {
    const fake = new FakeObsidian();
    fake.addFile("Vault.md");
    const stale = fake.addFolder("Old");
    fake.addFile("Old/Old.md");
    await fake.rename(stale, "New");
    const nodes = service(fake);
    await nodes.reconcileRenamed(fake.requireFolder("New"), "Old");
    expect(fake.requireFile("New/New.md")).toBeDefined();
    const empty = fake.addFolder("Before");
    await fake.rename(empty, "After");
    await nodes.reconcileRenamed(fake.requireFolder("After"), "Before");
    expect(fake.files.has("After/After.md")).toBe(false);
  });
});
