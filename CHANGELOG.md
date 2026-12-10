# Changelog

## Unreleased

## 0.14.4 - 2026-12-10

- Allow child-node creation, including creation from selected text, when the parent note is open in multiple tabs and the ordering data agrees.
- Keep existing sibling ranks when creating a child. When the current ranks cannot accommodate a new rank, show the new child with the unranked siblings in name order.

[Compare 0.14.3 and 0.14.4](https://github.com/ZHYX91/obsidian-folder-nodes/compare/0.14.3...0.14.4)

## 0.14.3 - 2026-12-07

- Keep selected Album and Files entries when the target note switches to Reading view. Insert links only into a live editing view, and enable insertion again when editing resumes.

- Refuse selection-based writes after the note switches to Reading view, and keep the original note intact.
- Pause automatic rename and missing-link creation when the settings version cannot be read.

[Compare 0.14.2 and 0.14.3](https://github.com/ZHYX91/obsidian-folder-nodes/compare/0.14.2...0.14.3)

## 0.14.2 - 2026-12-05

- Move nodes and files to the Vault root reliably. Keep an Explorer drop bound to the nodes shown in its preview, even if a folder at the same path is replaced while the move waits.
- Recheck Graph and Contents drop positions before writing, including hidden sibling gaps. Use the Vault name in root actions.
- Copy Album and Contents links through the window that owns the view, including pop-out windows.
- Keep toggle controls readable in narrow settings and fit node icons inside their handles.
- Match installation and first-use guide labels to the localized interface.

[Compare 0.14.1 and 0.14.2](https://github.com/ZHYX91/obsidian-folder-nodes/compare/0.14.1...0.14.2)

## 0.14.1 - 2026-11-30

- Keep revealed contents and album pages when switching between notes in the same folder. Preserve keyboard focus during refresh and keep thumbnails clickable while previews load.
- Refresh the open album when a media file changes in place, keeping revealed pages and focus. Restore keyboard focus after expanding a graph branch in a pop-out window.
- Apply ordering and structural property changes against the current Reading pane, preserving note text and rolling back earlier writes if a later step fails and the saved content still matches.
- Let Health and property migration preview scan notes whose open tabs agree. Report notes with different open contents as individual conflicts.
- Leave modified tab-navigation shortcuts available to Obsidian in settings.
- Explain graph rearrangement, selection-based node creation and album copy options in all twelve guides.

[Compare 0.14.0 and 0.14.1](https://github.com/ZHYX91/obsidian-folder-nodes/compare/0.14.0...0.14.1)

## 0.14.0 - 2026-11-27

- Rearrange nodes in the desktop 2D card graph. Reorder siblings under a parent that uses Manual child order. To move a node under a different parent, enable the separate setting in Node Graph and review the proposed path before confirming. The setting defaults to off.
- Sort the Album by name, creation time, or modification time in either direction. Shift selection follows the displayed order, and the keyboard opens the image menu next to its thumbnail.
- Copy links for all album images in the current order, including images on later pages. Choose image embeds or regular links and whether to leave blank lines in Content view settings. The copied links use full vault paths for pasting into notes in other folders of the same vault.
- Review every path in the bulk-organization and property-migration previews. Load additional rows in batches of up to 500. Blocking conflicts must still be resolved before applying a property migration.
- Reduce the download size by sharing message keys across the translated interface catalogs.

[Compare 0.13.4 and 0.14.0](https://github.com/ZHYX91/obsidian-folder-nodes/compare/0.13.4...0.14.0)

## 0.13.4 - 2026-11-25

- Keep selected settings tabs visible at narrow widths, preserve focus when changing tabs or detecting emoji fonts, and let translated controls wrap.
- Keep rename, move, and merge actions bound to their original files and folders. Refuse stale actions and reconcile unrelated renames during folder moves.
- Keep generated names portable after truncation, including Windows device names with superscript digits and names containing ASCII controls.
- Refresh graph nodes after canonical-note conflicts and reconcile attachment reference counts after folder moves and deletions. Reuse folder lookups within a graph update.
- Keep drafts and restore controls after a write fails. Make icon editing usable on narrow touch screens, give graph actions accessible names that match their captions, and keep the graph link status readable on narrow screens.
- Keep focus on a reorder button when an icon candidate reaches either end of the list.
- Align node terminology, graph counts and settings labels with the user guides in all twelve interface languages.

[Compare 0.13.3 and 0.13.4](https://github.com/ZHYX91/obsidian-folder-nodes/compare/0.13.3...0.13.4)

## 0.13.3 - 2026-11-22

- Preserve managed node metadata and comments when changing visibility or rank. Keep the original line endings of untouched properties and note text, including mixed or CR-only files.
- Refuse merges that would change reference link destinations across empty or nested lists or when the two notes define the same label differently. Allow reference-looking text that continues an existing paragraph inside nested lists and quotes.
- Preserve visible links around inline code and HTML when merging notes, and refuse to append a note inside an open fence or comment. A definition in either note can no longer turn previously literal text in the other note into a link or image.
- Preserve both notes’ original body line endings when merging. Verify that transferred YAML values retain their types, and keep HTML-like prose and quoted attribute examples from blocking a safe merge.
- Recheck the moving subtree and link destinations before merging nodes, including merges into the Vault root.
- Keep differently spelled folders and their notes separate in bulk organization. Use each note’s previewed destination and refuse to overwrite an existing file even when the Obsidian cache has not indexed it yet.
- Protect lists and table separators when creating a node from a selection. Update only the verified selection and keep the new note when an editor write cannot be confirmed.
- Preserve keyboard focus across graph updates, clear stale node selections, and show feedback when a node action fails. Give settings tabs consistent accessibility relationships.

## 0.13.2 - 2026-11-21

- Allow table selection link edits to settle, including Obsidian’s column width adjustments, before saving the source note. Keep the new node if the link edit cannot be confirmed.

## 0.13.1 - 2026-11-21

- Verify and save the source link before opening a node created from a table selection.
- Keep cell boundaries intact when creating nodes from selections in quoted tables and tables with short column separators.
- Refuse node merges that would relocate a relative reference definition inside a blockquote.
- Check links after a fenced code block closes inside a nested blockquote before merging nodes.
- Make the three expandable settings guides easier to find with the theme accent.

## 0.13.0 - 2026-11-20

- Make folder-node creation from missing links opt-in in Selection & naming. Reading view and Live Preview honor the requested pane and anchor. Matching periodic links take priority when Chrono Notes link creation is enabled.
- Allow missing links to create a node at the Vault root when Obsidian uses the root as its default new-note location.
- Keep settings tabs styled when disabling the last Node Graph in their window.
- Keep scroll position and keyboard focus when changing a node name's prefix or suffix settings.
- Keep sibling reordering responsive when releasing the mouse just after crossing a card's icon or label.
- Explain in the selected language which note to close in extra tabs before retrying a move or ordering change.
- List existing Markdown files and folders missing a node note in the read-only health report.
- Clarify sibling reordering, localize invalid drop feedback, and skip hidden cards when deciding the drop direction. Fold optional settings tutorials while keeping warnings visible.
- Refresh only changed reference targets and isolate node-merge validation and rollback.

- Preserve distinct YAML property names containing Unicode spaces and neighboring top-level properties when updating node metadata.
- Serialize settings startup reads and accepted writes across plugin reloads, reject work after unload, and recheck stored schemas before writing to preserve incompatible data.

## 0.12.4 - 2026-11-09

- When following Obsidian’s language, honor explicit Simplified or Traditional Chinese scripts before region and ignore locale extensions.
- Use one cancellable bulk-organization planner for previews, commit validation, regression tests and scale checks, removing the duplicate synchronous implementation.

- Preserve the actual canonical note when native note renames synchronize the folder, including `.MD` extensions; refuse replaced objects or ambiguous resulting pairs.

- Plan repeated sorting, ordering-mode changes, placements and child appends from current note or editor state, preserving queued actions while Metadata Cache lags.

- Bind Markdown and WikiLink merge checks to the actual target file, reject vault-root links to the removed note, and recheck moved attachment identities before source removal.

- Keep large bulk-organization previews responsive while reducing unnecessary waits between progress checkpoints.

## 0.12.3 - 2026-11-02

- Update the development-only minimatch dependencies to 11.0.4 with reviewed legacy lint-call adaptations and installed-caller regression checks.

- Bound generated node names by complete graphemes, UTF-16 length and the UTF-8 filename budget including `.md`; let selection previews edit the name and show its final value before creation.
- Explain file and whole-subtree deletion using Obsidian's deletion setting, and refuse stale confirmations or queued deletions after the original target is moved, removed or replaced.

## 0.12.2 - 2026-11-01

- Refuse entity-encoded relative Markdown targets and unproved relative HTML destinations before a node merge moves or removes any files.
- Keep stopped Explorer adapters inactive when an earlier reveal or delayed decoration finishes, including after a restart.
- Retain the complete visible Canvas icon working set so large graphs settle after image loads or failures, and release callbacks when the viewport changes or closes.
- Keep Canvas hover tooltips inside the graph bounds, wrap long paths, and respect right-to-left placement.

## 0.12.1 - 2026-10-25

- Refuse merges whose source body, transferred properties or moved child notes still link or embed the source Node Note that would be removed, including aliases, headings, and block references.
- Bind icon and cover edits to their original folder, note, path, and icon value; reject stale edits and callbacks after unload, and invalidate old pickers.
- Preserve keyboard focus when reordering or removing visual candidates, label icon clearing separately from node deletion, and clarify merge consequences in translated short guides.
- Serialize development static-asset synchronization, use unique temporary files, and report watch failures without unhandled rejections.

## 0.12.0 - 2026-10-25

- Keep opened, edited, moved, or replaced notes when selection-based node creation cannot finish; report retained paths and remove only changes still owned by that operation.
- Stop new structural-property writes and paired renames after unload or when the original file or path changes, including queued callbacks; preserve compensation for already accepted changes.
- Explain empty, hidden, unmanaged, and incomplete Node Contents states with the current path and relevant navigation, management, Health, or session-reveal actions.
- Make Canvas graph arrow keys follow visible node positions, with Home and End selecting the first and last visible nodes.
- Clarify selection creation, unresolved-link creation, navigation, and recovery guidance across all twelve user-guide languages.

## 0.11.2 - 2026-10-23

- Refuse node merges that would change supported relative Markdown link targets, including multiline reference definitions and moved descendant notes.
- Recheck lifecycle, editors, file identity and source structure after all final merge reads; preserve notes and compensate owned changes if those conditions change before source removal.
- Clarify whole-node actions, merge precautions, deletion settings, and localized user guides.

## 0.11.1 - 2026-10-21

- Preserve recognized node-note spelling during renames and unknown YAML tokens around quotes and comments.
- Keep unknown block-list entries' original quoting and inline comments when hiding or showing a node.
- Prevent IME confirmation from submitting prompts and keep rule deletion stable during asynchronous saves.
- Align localized help, language navigation and host cursor preferences.

- Reject escaped quoted node-property keys before structural writes, preserving existing ranks, hidden markers, future tokens and note text instead of creating duplicate YAML keys or reporting an ineffective unhide.

## 0.11.0 - 2026-10-19

- Add complete interface translations for Traditional Chinese, Japanese, Korean, German, French, Spanish, Brazilian Portuguese, Russian, Vietnamese, and Arabic, alongside English and Simplified Chinese.
- Follow supported Obsidian language tags, preserve explicit language choices, and scope Arabic right-to-left settings to the plugin.
- Translate Node Graph commands, menus and notices through the shared catalogs, and update command labels immediately when the language changes.
- Keep YAML and link examples and numeric controls left-to-right inside Arabic settings so their syntax remains readable.
- Refresh existing File Explorer repair-button tooltips and accessible names when the interface language changes.
- Refresh the mobile ribbon menu label when switching languages, while preserving its configured action and position.
- Update already-open content and graph tab, navigation and active-window titles when switching languages, while retaining the graph viewport and search.
- Follow the host cursor style on plugin controls and drag surfaces instead of forcing browser hand cursors.
- Clarify node actions and safety messages, and provide linked user guides and consistent manual-installation instructions in every supported language.

## 0.10.7 - 2026-10-11

- Keep the clicked File Explorer row in place when collapsing near the bottom, and reclaim retained space as you scroll up.
- Add a representative long-list disclosure fixture and per-frame clicked-row measurements to distinguish stable middle-list behavior from scroll-boundary movement.

## 0.10.6 - 2026-10-11

- Keep vertical Node Graph expansion handles readable and preserve viewport position and the live search input across redraws.
- Keep vertical card titles clear of touch handles with shared card heights across DOM, Canvas, hit regions, edges, and viewport fitting.
- Honor Obsidian's configured link format when creating a node from selected text, and let users turn off confirmation before creating.
- Reject unsupported YAML frontmatter roots before writing node properties.
- Commit numeric settings after editing, retain focused controls when settings persistence fails or recovers, and apply retained settings after a successful save retry.

## 0.10.5 - 2026-10-09

- Separate first-use instructions from advanced node operations in the English and Chinese guides.
- Explain incomplete and unmanaged nodes, whole-node actions, and maintenance previews directly in Management settings.
- Update the development dependency source-map-js to 1.2.2 to address its denial-of-service advisory.

## 0.10.4

- Settle breadcrumb and explicit File Explorer reveals after the host's deferred scroll, and align both missing-note and missing-folder repair buttons with their row labels.
- Preserve ordinary properties when merging notes, assign merged children target-relative manual ranks, and restore sibling ranks when a selection-created node is rolled back.
- Revalidate source notes, folders, and destinations after asynchronous rename and move preflights; leave the Vault root in place when its note is renamed natively.
- Refresh Node Graph links after reference-only changes, conceal hidden current-node contents, and retain same-named Markdown files inside unmanaged folders.
- Detect duplicate sanitized targets before bulk organization, prevent menu reordering across hidden siblings, and disable cancellation while property migration writes are submitting.

## 0.10.3

- Refresh command names and graph-button accessibility labels when changing interface language.
- Keep the session hidden-node command label synchronized after settings changes.
- Clarify bilingual migration and recovery guidance.

## 0.10.2

- Stop forward merge writes after unload before final trash dispatch, reject open node-note editors with recovery instructions, preserve concurrent edits through exact rollback receipts, and revalidate both notes and frozen child paths before deletion. Preserve BOM and valid YAML semantics when combining note content.

- Stop queued structural writes after unload, preserve compensating rollback, and bind selection-creation rollback to original objects, paths, and owned content, including automatic manual ranks.
- Remove owned Explorer status elements and release event listeners when workspace documents close.
- Refresh open views when changing language, clarify automatic language fallback, and localize common structural errors.
- Extend runtime coverage gates and whole-source inventory, add independent critical-file thresholds, and strengthen bilingual technical-document checks.
- Simplify bilingual setup and feature documentation and explain the manual-installation archive.

- Materialize File Explorer before revealing a node and check the loaded view's reveal capability.
- Keep native Explorer sorting in Name mode, restore the current host order after Manual mode, and keep manual ranks consistent with virtual-list positions so breadcrumb reveals stay visible.
- Keep Explorer icon decoration within the native text row height so late decoration does not shift reveal targets.
- Keep explicit native/breadcrumb Explorer reveal targets inside the actual viewport when plugin-owned Root or hidden-row geometry diverges from the host virtual model, without making ordinary refresh chase an offscreen active note.
- Refuse plugin reveal actions for property-hidden targets with an explanation; session reveal remains available through the Root eye.
- Add deep breadcrumb navigation fixtures and ordering handoff regressions, centralize Explorer host contracts, and update vulnerable development dependencies.

## 0.10.1

- Open the Node Graph from the folder shown in its Contents view and reveal files in the relevant workspace window.
- Recheck the source editor after creating a node from a selection, and reject stale Contents editor bindings before inserting links.
- Release styles for closed pop-out windows and let each Node Graph view own its viewport observer.
- Extract Node Graph toolbar construction without changing graph controls or saved view state.

## 0.10.0

- Added consistent Node Graph zoom, percentage reset, Fit, interaction help, and keyboard controls across DOM and Canvas rendering.
- Kept 2D wheel scrolling separate from Ctrl/Cmd+wheel zoom and added blank-space mouse panning in DOM 2D.
- Preserved small-graph pointer anchors, pan, and the supported zoom range across large-graph renderer changes; made 3D pinch follow its moving midpoint.
- Enlarged mobile zoom-percentage and help targets and added repeatable desktop and Android viewport acceptance scenarios.
- Smoothed File Explorer disclosure updates without rebuilding the tree and refreshed New node destinations when the active note changes.
- Bound failed node-creation rollback to the exact created note so a replaced or edited occupant is preserved.

## 0.9.4

- Separated structural node moves from manual sibling ordering so reparenting never changes a natural parent's sort mode implicitly.
- Normalized equivalent drag gaps to one stable insertion marker and required explicit manual mode for exact before/after placement.
- Simplified sparse ordering to a safe single-rank update or order-preserving full re-rank, closing dense, missing-rank, and safe-integer edge cases.
- Kept ambiguous canonical-note candidates visible as explicit conflicts and made Explorer hidden-status decoration converge without a mutation refresh loop.
- Kept unmanaged notes visible, rejected hidden-gap and stale-object drops, and checked known path collisions during drag previews.
- Refreshed metadata and resolved links incrementally without rebuilding the Explorer for body-only edits.
- Preserved Node Contents focus and scroll position across same-node refreshes and exposed an explicit per-parent child-order toggle.

## 0.9.3

- Contained current-node icons in a dedicated handle with bounded image, emoji, glyph, and SVG dimensions.
- Resolved short and explicit Lucide icon names against Obsidian's prefixed icon registry instead of incorrectly inheriting a parent icon.
- Kept expanded Node Graph content reachable above and to the left while preserving the screen anchor, including graphs smaller than the viewport.
- Hardened GitHub publication against transient reads and interrupted uploads with verified draft recovery.

## 0.9.2

- Separated the current graph scope from selection-based subtree and local actions, with named targets and an explicit return to global scope.
- Unified icon, expansion-handle, and context-menu selection across graph renderers; added first-level File Explorer reveal and explicit whole-branch actions.
- Preserved graph viewport anchors and keyboard toggle focus during expansion, matched handle backgrounds, and kept unrelated nodes readable.
- Centered emoji icons, removed duplicate Canvas focus-card rendering, and widened expansion handles to show complete child counts without reducing title space.

## 0.9.1

- Extended horizontal Node Graph cards with children to place their expansion handles beside a
  shared sibling icon/title area, keeping text widths equal and card widths stable when collapsed.
- Aligned 2D and 3D label space, touch targets, and handle hit regions with the extended card bounds,
  and refined card seams, leaf corners, and expanded-state icons.
- Refreshed the Node Graph screenshots with colored icons and an all-English example.

## 0.9.0

- Replaced empty File Explorer disclosure arrows with passive leaf dots when a hidden canonical
  Node Note is the only child, restoring the native arrow as soon as visible content appears.
- Made Node Graph focus follow the nearest visible ancestor when direct, whole-branch, or range
  collapse hides the selected descendant, without changing temporary search restoration.
- Simplified Node Contents with ancestor-only breadcrumbs, one clickable current-node card, an
  integrated graph action, session-preserved section disclosure, hidden zero-count sections, and
  one unified empty state.
- Reduced selection-creation confirmation to creation location, short node name, and alias policy
  while retaining exact Vault-relative wikilink generation, stale checks, and rollback internally.
- Split Prefix and Suffix into conditional groups with independent validated Obsidian/Moment
  timestamp formats and live previews, including a result-preserving schema-2 migration.

## 0.8.0

- Consolidated manual order, sparse rank, and hidden-subtree state into the concise `folder-nodes`
  Text List while retaining compatibility reads for every published legacy property.
- Added an explicit preview-first property migration with conflict and stale-preview checks,
  source-preserving writes, exact rollback, non-canonical reports, and combined read-only Health.
- Simplified Node Graph by removing persistent include and node/subtree exclusion rules; the same
  Node Note `hidden=true` token now controls subtree visibility across Explorer, Contents, and Graph.
- Added a stateful eye beside the pinned Root row to reveal hidden subtrees for the current session
  without changing YAML, including touch-sized and accessible controls. Explicit hidden nodes now
  use a purple Hidden text badge instead of a second eye; Unmanaged, Incomplete, and Conflict use
  gray, orange, and red text badges, while inherited descendants remain muted with source details.
- Shortened Folder Node context menus and moved the complete action set into one grouped,
  touch-friendly panel shared across Contents, Graph, native folders, and Node Note tabs.
- Merged homepage controls into General and moved unmanaged rules and maintenance into a dedicated
  Management tab while preserving the imperative five-tab settings surface.
- Kept incremental Node Graph record order identical to a complete hierarchy rebuild so newly
  discovered branches cannot shift otherwise stable 3D coordinates.
- Updated the non-major development-tool group used by lint, tests, coverage, DOM fixtures, and
  production bundling.

## 0.7.2

- Migrated release handoff to the single Candidate Bundle v3 contract backed by release-core 2.0,
  with source-candidate and transport-candidate verification kept as separate claims.
- Added repository-owned fixtures and scenario declarations for independently reproducible desktop
  and Android-emulator acceptance of hidden nodes, graph behavior, and node creation.

## 0.7.1

- Restored the exact production assets from the fixed candidate handoff before detached GitHub publication and post-verification jobs validate it, keeping those jobs independent from untracked build output.

## 0.7.0

- Added portable `folderNodeHidden: true` markers with inherited subtree hiding across File Explorer, Node Contents, and Folder Nodes Graph; included a persistent master switch, session-only reveal, explicit/inherited status feedback, unmanaged precedence, and merge-safe metadata handling.
- Rebuilt Node Graph around progressive per-scope expansion, independent multi-branch and range controls, node-card handles, native search with state restoration, and session-only expansion that returns to a safe one-level default after restart.
- Refined Node Graph focus so blank-space clicks, taps, and Escape clear selection while parents, direct children, siblings, and visible link neighbors retain context; sibling descendants and unrelated branches remain subdued.
- Kept structure as the permanent graph skeleton and replaced Structure/Links/Hybrid with a default-off resolved-link overlay, including compatible migration of existing workspace relation state.
- Unified 2D and 3D around one incrementally refreshed graph scene, preserving all visible structure edges, constant-DOM Canvas rendering, readable large-graph presentation, narrow/coarse-pointer controls, and unobstructed status feedback.
- Added Android support while keeping HTML5 node/file drag-and-drop desktop-only; mobile retains native folder moves plus plugin Move, Move up, and Move down actions.
- Reconciled child-owned sparse rank metadata after a folder is moved natively across parents, preventing a stale source-parent rank from disturbing a manual target order.
- Replaced the icon-versus-file-name guide's unexplained numeric examples with neutral `Project`, `A Project`, and `📓 Project` comparisons.
- Removed the initialization gate: Folder Nodes now classifies managed folders and Markdown continuously, synchronizes unambiguous complete pairs immediately, and keeps native creation non-destructive.
- Added neutral Incomplete node and gray Unmanaged states for both folder and Markdown halves, with explicit complete, convert, Set as unmanaged, and Manage again actions.
- Kept New node beside Obsidian's native New note and New folder actions so users can create a complete pair atomically or complete either native half later.
- Replaced wildcard-looking unmanaged-rule labels with plain-language name-start rules and kept exact Markdown and folder-subtree exclusions in plugin settings.
- Replaced initialization with optional preview-first bulk organization in General settings, including a cancellable responsive scan and exact create, move, skip, and conflict paths.
- Reindexed migration candidates by parent folder, eliminating the previous folder-by-Markdown quadratic scan and adding 100,000-item scan coverage.
- Added an Emoji font setting that detects a curated set of installed color fonts, previews complex sequences, applies the choice across workspace windows, and safely falls back to the system stack.

## 0.4.0

- Made the embedded stylesheet the single runtime authority in every Obsidian window, with one versioned plugin-owned constructable stylesheet that is refreshed after host CSS lifecycle changes and removed on unload.
- Removed native stylesheet readiness probing, delayed retries, all dual-path fallback logic, and the duplicated active release stylesheet.
- Closed Obsidian 1.13 cold-start races by registering the final readiness check before accessing the root Workspace document and moving root-document events, authoritative styles, and one-time workspace initialization behind that boundary.
- Replaced bordered icon badges with one frameless, fixed-size visual slot; normalized SVG, glyph, emoji, image, and color-swatch sizing; and made `color:` a foreground color for glyph/Lucide visuals or a circular fallback only after every base candidate fails.
- Center-aligned decorated File Explorer rows so SVG, image, emoji, and status-badge baselines cannot change row height.
- Aligned Folder Nodes with Obsidian's native file and folder actions: native note move/delete remains note-only, native folder actions remain subtree-wide, canonical folder/note renames stay synchronized, and explicit “containing node” actions handle whole-node operations.
- Made folder-only nodes a supported neutral state, removed automatic Node Note recreation and ordinary-Markdown conversion, and kept startup validation read-only.
- Made selection-created links safe inside Markdown table cells with `\|` aliases and fail-closed rejection for cross-cell or cross-row selections.
- Refined Settings hierarchy and icon guidance, added a visible badge distinction between property icons and filename characters, separated glyph/CJK/emoji font fallbacks, and measured title-icon alignment without changing title text.
- Corrected real-host UI regressions by shielding settings tabs from theme button overrides, strengthening property-icon badge contrast, documenting color-only and accented-icon behavior, and aligning title badges to the first title line inside padded editor hosts.
- Added direct Folder Node creation for unresolved managed Markdown links, including transactional explicit paths, modifier-click panes, and optional `[[a|b]]` display aliases.
- Added a Selection & naming explanation card and expanded the aliases switch across selection and unresolved-link creation.
- Aligned unmanaged folder and Markdown metadata in Node Contents with one shared status badge and separate Folder/MD type columns.
- Rebuilt structural operations around one serialized coordinator, FileManager-only rename/move, preflight validation, post-validation, and recoverable rollback.
- Replaced coarse event suppression with expected-event attribution at Vault event boundaries; added full managed startup repair and recursive adoption of formerly ignored subtrees.
- Scoped File Explorer observation and event handling to each Explorer leaf, including popouts, with batched decoration and complete unload cleanup/restoration.
- Moved note-title visuals outside editable title text so icons cannot enter node names, cursors, selections, or copied titles.
- Added coalesced path-targeted refreshes and an incremental reverse-reference index to remove repeated full-Vault rendering scans.
- Added real single-file drops in Contents, independent section pagination, cancellable image loading, and explicit link-only behavior for multi-selected drags.
- Hardened Windows/grapheme path sanitization, case-only canonical names, malformed-frontmatter refusal, nested settings normalization, migration TOCTOU checks, non-Markdown target collisions, and modal cancellation during writes.
- Expanded behavioral, runtime-lifecycle, architecture-contract, rollback, event-coordination, refresh-storm, and 100,000-item performance coverage.

- Made initialization explicit before automatic synchronization, with distinct uninitialized and maintenance states.
- Removed the partial built-in Node Note template feature; new nodes use blank notes or selection content.
- Added protected system folders plus two unified unmanaged-content rule groups, with exact paths and first-release `.`/`_` name-prefix defaults for both Markdown files and folders.
- Added warning-marked incomplete nodes and explicit repair or unmanaged-rule actions in Node Contents.
- Added a pinned, non-collapsible Root row to File Explorer with distinct active and missing-note states.
- Normalized Vault root paths so root breadcrumbs do not render duplicate separators.
- Fixed an Explorer icon MutationObserver feedback loop that could freeze Obsidian after assigning a Node Visual.
- Fixed File Explorer disclosure-arrow clicks for current Obsidian collapse-icon markup while retaining legacy compatibility.
- Added complete Node Contents menus through right-click, More actions, Shift+F10, and the Menu key, with third-party `file-menu` extension support.
- Added before/into/after child-node placement and ordinary-file into moves onto nodes, the current-node header, and breadcrumbs without file-order metadata.
- Added ordered `icon` Text/List declarations with local fallback, single-glyph candidates, `color:` accents, and preserved unknown entries.
- Added Visual Picker list editing, reorder controls, presets, diagnostics, and live File Explorer/Contents previews.
- Documented selection-body writes and wikilink replacement, canonical-note safety, deterministic manual ranks, and Root/Contents resolution.

## 0.3.0

- Added an optional Vault-root homepage with a command, Node Contents button, and startup preference.
- Split settings into General, Homepage, Icons & appearance, and Selection & naming pages.
- Added before/after/hidden File Explorer icon placement and optional Folder Node title icons with Obsidian-aligned sizing.
- Reworked Node Contents into Nodes, Album, and compact Files sections; fixed clipped names and removed fallback folder artwork from unstyled child nodes.
- Kept the Album static: GIFs render a still frame, videos render a type tile, and Folder Nodes provides no animation, video, or audio playback controls.
- Unified initialization and migration behind one exact-path preview and made Health strictly read-only.
- Added separate exact leaf-note and unmanaged-folder exemptions, including root `AGENTS.md` and `CLAUDE.md` defaults.

## 0.2.0

- Added editor context-menu selection creation with an exact path, alias, and wikilink preview.
- Added responsive Node Contents cards, lazy Vault image thumbnails, breadcrumbs, and bounded paging.
- Added Emoji, Lucide, Vault image, and CSS color Node Visuals with optional ancestor inheritance.
- Added before, into, and after File Explorer drag placement, complete-node merge, and template tokens.
- Added Follow Obsidian/English/Simplified Chinese UI and native-style settings, menus, modals, and notices.
- Finalized the first public ordering fields as `folderNodeChildrenSort` and `folderNodeSiblingRank`.
- Expanded bilingual product, UX, architecture, testing, release, and user documentation.

## 0.1.0

- Internal prototype; not publicly released.
