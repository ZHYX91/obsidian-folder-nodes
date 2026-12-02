import { vaultEntryPath } from "./paths";
import type { PlacementIntent } from "./placement";

/** A drag owns objects as well as paths; a replacement at the same path is not its target. */
export class PlacementSession<T extends { path: string }> {
  private source: T | null = null;
  private sourcePath = "";
  private intent: PlacementIntent | null = null;
  private bindings: Array<{ path: string; entry: T }> = [];

  public constructor(private readonly resolve: (path: string) => T | null) {}

  public start(source: T): void {
    this.clear();
    this.source = source;
    this.sourcePath = vaultEntryPath(source.path);
  }

  public preview(intent: PlacementIntent): boolean {
    this.intent = null;
    this.bindings = [];
    if (this.source === null || this.resolve(this.sourcePath) !== this.source || vaultEntryPath(this.source.path) !== this.sourcePath) return false;
    const paths = intent.kind === "move-into" ? [intent.parentPath]
      : [intent.gap.parentPath, intent.gap.previousSiblingPath, intent.gap.nextSiblingPath];
    for (const path of paths) {
      if (path === null) continue;
      const entry = this.resolve(path);
      if (entry === null) return false;
      this.bindings.push({ path, entry });
    }
    this.intent = structuredClone(intent);
    return true;
  }

  /** Crossing between descendants of one target does not grant a new ownership claim on the same gap. */
  public continuePreview(intent: PlacementIntent): boolean {
    if (this.matchesIntent(intent)) return this.ownsBindings();
    return this.preview(intent);
  }

  public commit(intent: PlacementIntent): { source: T; intent: PlacementIntent; stillAllowed: () => boolean } | null {
    const { source, sourcePath, bindings } = this;
    if (source === null || this.intent === null || !this.matchesIntent(intent)) return null;
    // The accepted bindings remain validatable after the UI clears or starts another drag.
    const stillAllowed = () => this.ownsBindings(source, sourcePath, bindings);
    return stillAllowed() ? { source, intent: this.intent, stillAllowed } : null;
  }

  private matchesIntent(intent: PlacementIntent): boolean {
    const previous = this.intent;
    if (intent.kind === "move-into") return previous?.kind === "move-into" && previous.parentPath === intent.parentPath;
    return previous?.kind === "insert" && previous.gap.parentPath === intent.gap.parentPath
      && previous.gap.previousSiblingPath === intent.gap.previousSiblingPath && previous.gap.nextSiblingPath === intent.gap.nextSiblingPath;
  }

  private ownsBindings(source = this.source, sourcePath = this.sourcePath, bindings = this.bindings): boolean {
    return source !== null && this.resolve(sourcePath) === source && vaultEntryPath(source.path) === sourcePath
      && bindings.every(({ path, entry }) => this.resolve(path) === entry && vaultEntryPath(entry.path) === vaultEntryPath(path));
  }

  public clear(): void {
    this.source = null;
    this.intent = null;
    this.bindings = [];
  }
}
