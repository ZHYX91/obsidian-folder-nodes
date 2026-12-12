import type { TFile, TFolder } from "obsidian";
import { FolderNodesError } from "../core/folder-nodes-error";

interface CreatedNodeReceipt {
  readonly folder: TFolder;
  readonly folderPath: string;
  readonly notePath: string;
  readonly content: string;
  noteRemoved?: boolean;
}

interface RecoveryPorts {
  assertFile(file: TFile, path: string): void;
  assertFolder(folder: TFolder, path: string): void;
  canonicalFile(path: string): TFile | null;
  currentEntry(path: string): unknown;
  trashFile(file: TFile, path: string, content: string, assertOwned: () => void): Promise<void>;
  trashFolder(folder: TFolder, path: string): Promise<void>;
  withVerifiedContent(file: TFile, path: string, content: string, write: () => Promise<void>): Promise<void>;
}

/** Creation receipts own only exact changes, never later user edits or replacement objects. */
export class CreatedNodeRecovery {
  private readonly receipts = new WeakMap<TFile, CreatedNodeReceipt>();

  public constructor(private readonly ports: RecoveryPorts) {}

  public set(note: TFile, receipt: CreatedNodeReceipt): void {
    this.receipts.set(note, receipt);
  }

  public async withVerifiedContent(note: TFile, write: () => Promise<void>): Promise<void> {
    const receipt = this.receipts.get(note);
    if (receipt === undefined) throw new FolderNodesError("source_node_changed");
    const { notePath, content } = receipt;
    this.assertOwned(note, receipt);
    await this.ports.withVerifiedContent(note, notePath, content, () => {
      this.assertOwned(note, receipt);
      return write();
    });
  }

  public async rollback(note: TFile): Promise<void> {
    const receipt = this.receipts.get(note);
    if (receipt === undefined) throw new Error("Cannot safely roll back a node without its creation receipt");
    const { folder, folderPath, notePath, content } = receipt;
    const assertOwned = (): void => { this.assertOwned(note, receipt); };
    try {
      if (receipt.noteRemoved !== true) {
        assertOwned();
        await this.ports.trashFile(note, notePath, content, assertOwned);
        receipt.noteRemoved = true;
      }
      await this.ports.trashFolder(folder, folderPath);
      this.receipts.delete(note);
    } catch (cause) {
      // Report only artifacts that still exist, including a creation moved by the user.
      const paths = [note, folder].filter((entry) => this.ports.currentEntry(entry.path) === entry)
        .map((entry) => entry.path);
      if (paths.length === 0) throw cause;
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new FolderNodesError("created_node_retained", { paths: paths.join(", ") },
        `Created artifacts retained at ${paths.join(", ")}: ${reason}`, { cause });
    }
  }

  public assertOwned(note: TFile, { folder, folderPath, notePath }: Omit<CreatedNodeReceipt, "content">): void {
    this.ports.assertFolder(folder, folderPath);
    this.ports.assertFile(note, notePath);
    if (note.parent !== folder || this.ports.canonicalFile(folderPath) !== note
      || folder.children.length !== 1 || folder.children[0] !== note) {
      throw new Error(`Cannot use changed created folder: ${folderPath}`);
    }
  }
}
