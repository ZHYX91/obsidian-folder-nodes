# Folder Nodes

[English](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/README.md) · [简体中文](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.zh-CN.md) · [繁體中文](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.zh-TW.md) · [日本語](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.ja.md) · [한국어](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.ko.md) · [Deutsch](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.de.md) · [Français](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.fr.md) · [Español](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.es.md) · [Português (Brasil)](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.pt-BR.md) · [Русский](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.ru.md) · [Tiếng Việt](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.vi.md) · [العربية](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.ar.md)

Keep a folder and its same-named note together in Obsidian. For example, `A/A.md` belongs to folder `A`; Folder Nodes treats this pair as a *node*. Browse its children, files, and connections without replacing Obsidian's File Explorer. If either half is missing, it appears as **Incomplete** for you to fix or leave unmanaged.

## Installation

### Community Plugins

Open **Settings → Community plugins → Browse**, search for **Folder Nodes**, install it, and enable it. If it is not available in your catalog, use manual installation.

### Manual installation

Download the versioned `folder-nodes-<version>.zip` from the [latest release](https://github.com/ZHYX91/obsidian-folder-nodes/releases/latest) and extract its `folder-nodes` directory into `Vault/.obsidian/plugins/`. You can also install the three loose files below.

Download one matching release and place these three files in `Vault/.obsidian/plugins/folder-nodes/`:

- `main.js`
- `manifest.json`
- `styles.css`

Reload Obsidian and enable Folder Nodes. Do not mix runtime files from different releases.

### Upgrade

Keep `Vault/.obsidian/plugins/folder-nodes/data.json` when it exists. Replace only the three runtime files above unless you intentionally want to reset plugin preferences and unmanaged rules.

## Usage

### Getting started

1. In File Explorer, choose **New node** and name it `Projects`. Folder Nodes creates the folder and its note, `Projects/Projects.md`.
2. Click the folder name to open its note. Open **Node contents** to browse its children, pictures, and files.
3. Existing folders without a matching note (and notes without a matching folder) appear as **Incomplete**. Complete the pairs you want to manage or mark them **Unmanaged** to leave them alone.

### More actions and safeguards

1. Use **Create Folder Node from selection** to turn selected text into a child node. With **Create folder nodes when opening missing links** enabled in **Selection & naming**, opening an unresolved `[[a]]` or `[[a|b]]` link can also create a complete Folder Node.
2. Open **Node contents** to browse the current node's children, media, and files. Right-click, More, or Shift+F10/Menu opens the same actions.
3. Open **Node Graph** to browse the hierarchy: Global covers the Vault, Subtree anchors one node, and Local adds its parent. Expand branches, search, switch between 2D/3D, or enable **Show links** to overlay references.
4. On desktop, drag cards in **Node Contents** to reorder nodes under the same parent. In **File Explorer**, you can also move a node by dropping it on the destination folder. Exact placement before or after a sibling requires **Manual** child order on the parent. On Android, use the native folder move or **Move / Move up / Move down**.
5. Native Move/Delete operates on the selected file or folder; a native rename of a complete node's folder or Node Note also synchronizes the other half when unambiguous. Commands labelled **containing node** explicitly act on the whole Folder Node. Check the target before moving or deleting.
6. **Organize incomplete nodes** and **Migrate Folder Nodes properties** always preview the paths before confirmation; **Check Folder Nodes health** is read-only. Cancel if the proposed scope differs from your intention.

On desktop, choose **Rearrange nodes** in a 2D graph to reorder nodes under a parent with manual ordering. To move a node into another folder, enable **Node Graph → Allow drag-and-drop to change node hierarchy** (off by default), drop it in the center of the new parent, and confirm the destination. 3D and large Canvas graphs are for browsing.

In the album, **Album sorting** sets the order. **Copy all image links** copies links to every image in that order, including later pages. Under **General → Content view**, choose embeds or regular links and whether to leave blank lines between them.

Node Contents shows the current path and explains empty, hidden, unmanaged, or incomplete states. Use the available buttons to open a valid parent, review management rules, run read-only Health, or reveal hidden nodes for this session. In Canvas graphs, arrow keys move toward the nearest node in that screen direction; Home and End select the first and last visible nodes.

If creation fails after a note was created, cleanup removes only files it can still prove are unchanged and owned by that operation. An opened or edited note is kept. The error lists the remaining paths and reason: save and review those files before removing anything manually.

### Before merging nodes

Save and close every tab editing the **source and target Node Notes and the Markdown descendants being moved** before starting **Merge node**. The merge moves children into the target folder, appends the source note's body to the target note, and then removes the source folder according to Obsidian's deletion setting.

The merge checks supported relative Markdown links such as `../Reference.md` before writing. It refuses links whose targets would change, unsupported relative reference definitions (including a destination on the next line), and other ambiguous destinations. It does not rewrite relative links. Resolve the reported links before retrying, keep a recoverable copy of important notes, and check links and attachments after a successful merge. If an editor opens, checked notes change, or the plugin unloads before source removal, the operation stops and attempts to roll back its own changes while preserving user edits.

## Screenshots

### Node contents

Open a folder's child notes, pictures, videos and other files from one sidebar. Files you've chosen not to manage are still accessible.

![Folder Nodes sidebar showing child nodes, visual media, and unmanaged files](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-contents-en.png)

[Album photo credits](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/assets/PHOTO-CREDITS.md).

### File Explorer

Keep using Obsidian's own File Explorer. Folder Nodes adds a Root entry, shows which folders have a matching note, and lets you choose icons or reorder nearby nodes. Regular file and folder actions still work.

![Obsidian File Explorer showing the Root eye and Folder Nodes status badges](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-explorer-en.png)

### Node Graph

Browse every managed node with Global, focus on one node and its descendants with Subtree, or show a node alongside its parent and nearby connections with Local. Expand branches as needed and switch between 2D and 3D.

![Folder Nodes Graph showing an expanded Projects subtree](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-graph-en.png)

### Icons & appearance

Use a picture from your vault, a Lucide icon, a letter, emoji or a color. The settings page shows a live preview.

![Folder Nodes Icons and appearance settings](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-settings-icons-en.png)

### Selection & naming settings example

This example shows naming and alias settings. The current page also includes **Confirm before creating**, enabled by default. For creation from selected text, it opens a separate preview of the node name, destination, and aliases. The selected text becomes the new note body.

![Selection & naming settings example](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-creation-en.png)

## Features

- **Folder-based nodes.** Create, rename, move, merge, reorder, and delete complete Folder Nodes while keeping Obsidian's native New note and New folder actions available.
- **Clear incomplete states.** A folder without its same-named note, or a Markdown note without its matching folder, stays visible as **Incomplete** until you complete it or mark it unmanaged.
- **File Explorer integration.** Click a complete node's folder name to open its Node Note. The Root eye temporarily reveals nodes hidden by Folder Nodes for the current session. Name mode leaves Obsidian's native sibling order alone; Manual mode uses the sibling order you choose.
- **Node Contents sidebar.** Browse child nodes, a static media album, and ordinary files in separate paged sections. GIFs use still thumbnails; video and audio never receive inline playback controls.
- **Node Graph.** Structure is always the hierarchy. An optional **Show links** switch overlays resolved links between Node Notes without changing the structural layout.
- **Create from selected text.** Choose **Create Folder Node from selection** to create a child node, write the selected text into the new note, and replace the selection with a link. Links follow Obsidian’s global link-format settings. **Confirm before creating** defaults on and can be turned off in Selection & naming. Table-cell selections are handled safely; cross-cell selections are rejected before writing.
- **Create folder nodes when opening missing links.** Off by default. Opening a missing link in managed scope creates a folder and its same-named note. Editing the link text creates nothing. Matching periodic links are handled by Chrono Notes when its link creation is enabled. In managed scope, opening an unresolved `[[a]]` creates the complete `a/a.md` node; an explicit nested link path can also create missing ancestor nodes. With aliases enabled, `[[a|b]]` writes `b` to `aliases`. Unsafe or unmanaged targets keep Obsidian's native behavior.
- **Node icons.** Read one Obsidian `icon` Text/List as ordered image, Lucide, glyph, emoji, or `color:` candidates, with optional ancestor inheritance.
- **Hidden subtrees.** A node can store `hidden=true`. Folder Nodes then hides that subtree only in File Explorer, Node Contents, and Folder Nodes Graph; Obsidian Search, Quick Switcher, backlinks, native Graph, links, and direct file access still work.
- **Unmanaged boundaries.** Exact paths and name-start rules let you exclude Markdown files or whole folder subtrees from Folder Nodes management without hiding them.
- **Preview-first maintenance.** Bulk organization and legacy-property migration show what will change before writing. Conflicts or ambiguous input stop the operation instead of guessing.
- **Local-only operation.** Folder Nodes does not upload Vault content or make network requests.

## Requirements and compatibility

- Obsidian **1.12.7 or later**.
- Desktop Obsidian and Android Obsidian are supported. Android uses menus and native folder moves instead of HTML5 drag-and-drop.
- iOS compatibility has not been verified.
- A complete node uses exactly one same-named Node Note. Unmanaged rules define boundaries where Folder Nodes does not perform structural actions.

## Settings

- **General** — interface language, hidden-marker behavior, optional Root homepage, and album link formatting under **Content view**.
- **Management** — unmanaged Markdown/folder rules, bulk organization, property migration, and read-only Health. By default, Markdown names beginning with `.` or `_` and root `AGENTS.md` / `CLAUDE.md` are unmanaged; folders whose names begin with `.` or `_` are unmanaged. Protected Vault/system folders remain outside managed structure.
- **Icons & appearance** — icon inheritance, File Explorer placement, note-title display, and emoji font selection.
- **Selection & naming** — confirmation for selected-text creation, aliases, plus optional prefix/suffix naming sources and timestamp formats.
- **Node Graph** — enablement, default dimension, 2D direction, and large-graph thresholds.

**Follow Obsidian** selects the corresponding supported interface language from Obsidian. You can also choose an interface language manually. Switching languages does not change note contents, filenames, or node properties.

## Folder Nodes property

Folder Nodes stores structural options in one flat Obsidian Text List named `folder-nodes`. Defaults are omitted, and the property is removed when no tokens remain.

```yaml
folder-nodes:
  - order=manual
  - rank=1024
  - hidden=true
```

- `order=manual` enables manual child ordering for that parent.
- `rank=N` stores a child's manual order number, which usually needs no manual editing.
- `hidden=true` hides the node and its managed children in File Explorer, Node Contents and Node Graph. It does not delete files or affect Obsidian Search.

Published legacy fields `folderNodeChildrenSort`, `folderNodeSiblingRank`, and `folderNodeHidden` remain readable. Use **Management → Migrate Folder Nodes properties** to preview the exact notes that would change. Update Folder Nodes on every device first, then confirm the migration. Startup never migrates note properties automatically.

## Icon property

The `icon` property accepts one string or a flat list of strings:

```yaml
icon:
  - "[[Assets/project.svg]]"
  - "lucide:folder-tree"
  - 文
  - "color:#7c3aed"
```

Folder Nodes tries base candidates in order. A missing image falls through to the next candidate. The first valid `color:` value colors a text/Lucide icon; for emoji and images it is used only as a fallback swatch if no base candidate can be displayed.

The picker loads the current list, supports add/remove/reorder/presets, and previews File Explorer and Node Contents. Unknown or multi-grapheme values cannot be saved through the picker. Inheritance begins only after the current node has no usable local candidate.

## Limitations

- Structural identity is the current normalized Vault path, not a permanent node ID.
- Alternate canonical note names such as `README.md`, `index.md`, or `_A.md` are not supported.
- Merge stops on path or frontmatter conflicts and relative-link safety refusals rather than offering a complex conflict-resolution UI or a general link rewriter; see **Before merging nodes**.
- Android has no HTML5 drag handles or drop targets.
- Node visuals do not fetch remote images, recolor arbitrary inline SVG, generate PDF/video thumbnails, preview HEIC/HEIF, or provide inline video/audio playback.
- Node Contents is not a second complete Vault tree and does not transactionally move multiple ordinary files.
- Very large graphs switch to Canvas rendering. Structure remains complete; only the optional link overlay is bounded.

## Privacy and security

Folder Nodes runs locally and makes no network requests. It reads Vault paths, metadata, and note text only for documented features such as structure checks, migration previews, link indexing, and Node Graph.

User actions can create, edit, move, rename, merge, or trash notes and folders. Multi-step operations are serialized and check known conflicts; preview-first maintenance rechecks targets before commit. Merge checks supported relative links and refuses unsafe or ambiguous destinations. Complete-node deletion follows **Obsidian's configured deletion setting**, which need not be the system trash.

The plugin writes generated Markdown links to the system clipboard only after an explicit copy action and **never reads the clipboard**. Preferences and unmanaged rules stay in plugin `data.json`; structural tokens stay in Node Notes.

For security reports, use the repository's [security policy](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/SECURITY.md).

## Development

Use Node.js **24.19.0** and npm **11.17.0**.

```bash
npm ci
npm run check
npm run release:check
```

Project documents:

- [Product requirements](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/product-requirements.md)
- [UX specification](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/ux-spec.md)
- [Architecture](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/architecture.md)
- [Testing strategy](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/testing-strategy.md)
- [Changelog](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/CHANGELOG.md)
- [Contributing](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/CONTRIBUTING.md)

## Support

- [Q&A](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/q-a) for usage and configuration questions.
- [Ideas](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/ideas) for feature and workflow proposals.
- [Show and tell](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/show-and-tell) for tips and examples.
- [GitHub Issues](https://github.com/ZHYX91/obsidian-folder-nodes/issues/new/choose) for reproducible bugs and concrete feature requests.

When filing a public issue, include the Folder Nodes version, Obsidian version, operating system, a synthetic folder structure, and exact reproduction steps. Remove private Vault paths and note content.

## License

[MIT](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/LICENSE) © ZhengYX
