# Folder Nodes

[English](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/README.md) · [简体中文](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.zh-CN.md) · [繁體中文](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.zh-TW.md) · [日本語](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.ja.md) · [한국어](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.ko.md) · [Deutsch](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.de.md) · [Français](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.fr.md) · [Español](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.es.md) · [Português (Brasil)](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.pt-BR.md) · [Русский](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.ru.md) · [Tiếng Việt](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.vi.md) · [العربية](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/docs/i18n/README.ar.md)

Keep a folder and its same-named note together in Obsidian. For example, `A/A.md` belongs to folder `A`; Folder Nodes treats this pair as a *node*. Browse its children, files, and connections without replacing Obsidian's File Explorer. If either half is missing, it appears as **Incomplete** for you to fix or leave unmanaged.

## Installation

### Community Plugins

Open **Settings → Community plugins → Browse**, search for **Folder Nodes**, install it, and enable it. If it is not available in your catalog, use manual installation.

### Manual installation

Download `folder-nodes-<version>.zip` from the [latest release](https://github.com/ZHYX91/obsidian-folder-nodes/releases/latest). Extract the included `folder-nodes` directory into `Vault/.obsidian/plugins/`. Alternatively, put `main.js`, `manifest.json`, and `styles.css` from one release into `Vault/.obsidian/plugins/folder-nodes/`. Reload Obsidian and enable Folder Nodes.

### Upgrade

When upgrading, replace only those three files. Keep `data.json` to preserve your preferences and unmanaged rules.

## Usage

### Getting started

1. In File Explorer, choose **New node** and name it `Projects`. Folder Nodes creates the folder and its note, `Projects/Projects.md`.
2. Click the folder name to open its note. Open **Node contents** to browse its children, pictures, and files.
3. Existing folders without a matching note (and notes without a matching folder) appear as **Incomplete**. Complete the pairs you want to manage or mark them **Unmanaged** to leave them alone.

### Move and reorder nodes

On desktop, drag **Node contents** cards to reorder children of the same parent. For a precise position before or after another child, set the parent’s child order to **Manual**. You can move a node to another folder in **File Explorer**. On Android, use the native folder move or the **Move**, **Move up**, and **Move down** menu actions.

On desktop, choose **Rearrange nodes** in a 2D graph to reorder nodes under a parent with manual ordering. To move a node into another folder, enable **Node Graph → Allow drag-and-drop to change node hierarchy** (off by default), drop it in the center of the new parent, and confirm the destination. In any graph, select a movable node and choose **Move node** for moving and manual reordering.

Obsidian’s native Move and Delete act on the selected file or folder. From a note tab, choose a command labeled **containing node** to act on the whole folder. Renaming either half of a complete node also renames its partner when the pair is unambiguous.

### Copy links from the album

In the album, **Album sorting** sets the order. **Copy all image links** copies links to every image in that order, including later pages. Under **General → Content view**, choose embeds or regular links and whether to leave blank lines between them. By default, each image is copied as an embed on its own line, with no blank lines. Images inside subfolders are excluded.

### Before merging nodes

Save and close every tab editing the **source and target Node Notes and the Markdown descendants being moved** before starting **Merge node**. The merge moves children into the target folder, appends the source note's body to the target note, and then removes the source folder according to Obsidian's deletion setting.

Before writing, Folder Nodes checks relative Markdown links such as `../Reference.md`. If a target would change or a link is ambiguous, fix the reported link before retrying. Keep a recoverable copy and check links and attachments afterward. If the merge stops, Folder Nodes tries to undo its own changes. Save your edits and review any paths named in the error.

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

- **Create from selected text.** For example, if you confirm the name `Trip`, the selected text becomes the body of `Trip/Trip.md` under the chosen parent. A link to that note takes its place in the original note. The name and destination are shown for confirmation by default; a selection spanning several table cells cannot be moved.
- **Create from a missing link.** Enable this in **Selection & naming** to create `a/a.md` when you open an unresolved `[[a]]` in a managed folder. It is off by default. Chrono Notes can handle matching periodic links.
- **Browse files and references.** Node contents groups child nodes, the album, and files. GIFs use still thumbnails; video and audio never receive inline playback controls. In Node Graph, **Show links** overlays references on the folder hierarchy.
- **Hide or exclude.** Hidden subtrees still appear in Obsidian Search and Quick Switcher. The Root eye reveals them for this session. Unmanaged paths remain accessible and are excluded from structural actions.
- **Check and repair.** The health check is read-only. Organizing incomplete nodes or migrating old properties previews the affected paths before you confirm.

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
