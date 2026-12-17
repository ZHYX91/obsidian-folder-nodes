import { getLanguage } from "obsidian";
import { FolderNodesError } from "../core/folder-nodes-error";
import { LANGUAGE_OVERRIDES } from "./locale-overrides";
import { isInterfaceLanguage, type AvailableInterfaceLocale } from "../core/interface-languages";
import type { InterfaceLanguage } from "../core/types";

const zh = {
  "showEarlierTabs": "显示前面的选项卡",
  "showMoreTabs": "显示后面的选项卡",
  finalNodeName: "最终节点名称",
  deleteFileConfirm: "按 Obsidian 的删除设置删除文件“{path}”。若设置为永久删除，将无法从回收站恢复。",
  deleteNodeConfirm: "按 Obsidian 的删除设置删除节点“{path}”的整个文件夹，包括节点笔记、全部子文件夹和文件。若设置为永久删除，将无法从回收站恢复。",
  "viewManagementRules": "查看管理规则",
  "errorCreatedFileOpen": "已保留 {path}，因为它已在 Markdown 窗格中打开。请先保存并检查笔记，再决定是否手动删除。",
  "errorCreatedNodeRetained": "自动清理已停止。保留的产物：{paths}。原因：{reason}",
  "helpAndSupport": "帮助与支持",
  "userGuide": "使用指南",
  "reportIssue": "报告问题",
  settings: "Folder Nodes 设置", general: "常规", management: "管理", homepage: "主页", icons: "图标与外观", naming: "选区与命名", nodeGraph: "节点图谱",
  openNodeGraph: "打开节点图谱", openInNodeGraph: "在节点图谱中打开", openSubtreeNodeGraph: "打开此节点的子图谱", openLocalNodeGraph: "打开此节点的局部图谱", nodeGraphDisabled: "节点图谱已在设置中关闭。", noVisibleGraphNode: "当前笔记不属于可显示的文件夹节点。",
  applyHiddenNodes: "应用隐藏标记", applyHiddenNodesDesc: "开启后，folder-nodes 列表中包含 hidden=true 的节点及其所有下级节点不会显示在 Folder Nodes 的文件列表、节点内容和节点图谱中。关闭后会重新显示它们，但不会删除隐藏标记。",
  hideNode: "隐藏节点", unhideNode: "取消隐藏节点", hiddenNode: "隐藏", hiddenNodeDetail: "此节点及其子树被隐藏", hiddenByNode: "由 {path} 隐藏",
  showHiddenNodesThisSession: "临时显示隐藏节点", hideHiddenNodesThisSession: "恢复隐藏节点", hiddenAgainOnManage: "重新纳入管理后，此节点会按 {path} 的隐藏标记再次隐藏。",
  settingsReadOnly: "设置为只读", settingsReadOnlyDesc: "这些设置来自更新版本的 Folder Nodes（设置版本 {stored}，当前插件最多支持 {current}）。请先更新插件。为避免丢失设置，本版本不会改写 data.json。",
  settingsSavePending: "设置尚未保存", settingsSavePendingDesc: "刚才的设置更改尚未写入 data.json，但本次使用期间仍会保留。请点击“重试保存”。", retrySettingsSave: "重试保存",
  nodeGraphRulesRemoved: "已移除旧版节点图谱的 {count} 条包含/排除规则；没有改写任何笔记。现在统一使用节点笔记的 hidden=true 标记控制可见性。",
  enableNodeGraph: "启用节点图谱", enableNodeGraphDesc: "在命令面板和右键菜单中启用“节点图谱”。关闭此选项会同时关闭已打开的节点图谱，不影响其他功能。",
  nodeGraphDisabledDesc: "节点图谱已关闭；Folder Nodes 的其他功能仍可正常使用。",
  nodeGraphDefaults: "默认视图", nodeGraphDefaultsDesc: "新打开的节点图谱使用这些默认值；已打开视图保留自己的范围、焦点、维度和链接开关。",
  nodeGraphDefaultDimension: "默认维度",
  allowNodeReparenting: "允许拖拽改变节点层级", allowNodeReparentingDesc: "开启后，桌面二维节点图谱的“重组节点”模式允许变更父节点。默认关闭，同一父节点内的排序及菜单移动仍可用。",
  nodeGraphRearrange: "重组节点", nodeGraphReparentPreview: "要将 {source} 移动到 {destination} 吗？",
  nodeGraphLayoutDirection: "2D 布局方向", nodeGraphLayoutDirectionDesc: "让节点从左向右排列，类似思维导图。即使两个节点不在同一分支，也可以显示它们之间的链接。",
  nodeGraphLeftToRight: "从左到右", nodeGraphTopToBottom: "从上到下",
  nodeGraphShowLinks: "显示链接",
  nodeGraphClearSearch: "清除图谱搜索",
  nodeGraphScope: "图谱范围", nodeGraphGlobalScope: "全局", nodeGraphSubtreeScope: "子树", nodeGraphLocalScope: "局部",
  nodeGraphScopePrefix: "当前范围：", nodeGraphBoundaryNode: "所选范围外的链接邻居",
  nodeGraphReturnGlobal: "返回全局", nodeGraphViewSubtree: "查看子树", nodeGraphViewLocal: "查看局部图",
  nodeGraphSubtreeStatus: "当前范围：{name} 的子树", nodeGraphLocalStatus: "当前范围：{name} 的局部图",
  nodeGraphSubtreeTarget: "查看 {name} 的子树", nodeGraphLocalTarget: "查看 {name} 的局部图",
  nodeGraphAlreadySubtree: "已显示 {name} 的子树", nodeGraphAlreadyLocal: "已显示 {name} 的局部图",
  nodeGraphExpandBranch: "展开此分支", nodeGraphCollapseBranch: "收起此分支",
  nodeGraphGlobalScopeTooltip: "浏览整个 Vault 的文件夹节点结构。",
  nodeGraphSubtreeScopeTooltip: "只浏览当前节点及其后代；必须先选择节点。",
  nodeGraphLocalScopeTooltip: "显示当前节点的父级上下文、向下可展开的子树和启用后的链接邻居；必须先选择节点。",
  nodeGraphSelectNodeFirst: "请先选择一个节点。",
  nodeGraphExpandRange: "展开范围", nodeGraphExpandRangeTooltip: "设置当前范围从锚点向下展开的层数。",
  nodeGraphExpandOneLevel: "展开下一层", nodeGraphExpandTwoLevels: "展开 2 层", nodeGraphExpandThreeLevels: "展开 3 层",
  nodeGraphExpandAll: "全部展开", nodeGraphCollapseToLevelOne: "收回到第 1 层",
  nodeGraphToggleBranch: "按住 Alt 切换完整分支",
  nodeGraphExpandChildren: "展开直接下级", nodeGraphCollapseChildren: "收起直接下级", nodeGraphActionCount: "{action}（{count} 个）",
  nodeGraphExpandAllGlobal: "展开整个全局（{count} 个节点）", nodeGraphExpandAllSubtree: "展开整个子树（{count} 个节点）", nodeGraphExpandAllLocal: "展开整个局部范围（{count} 个节点）",
  nodeGraphNoLinks: "当前范围没有可见链接", nodeGraphVisibleLinks: "{count} 条可见链接",
  nodeGraphDimension: "图谱维度", nodeGraphFitGraph: "适应视图",
  nodeGraphZoomIn: "放大", nodeGraphZoomOut: "缩小", nodeGraphResetZoom: "恢复 100% 缩放",
  nodeGraphZoomLevel: "当前缩放 {percent}%；点击恢复 100%", nodeGraphViewportHelp: "2D：拖动或滚轮平移，Ctrl/Cmd + 滚轮缩放。3D：拖动旋转，Shift + 拖动平移，滚轮缩放。+ / − 缩放，0 适应视图。",
  nodeGraphShowLinksTooltip: "在结构图上显示节点笔记之间的链接。",
  nodeGraphLargeGraphAria: "大型节点图谱；2D 拖动或滚轮平移，Ctrl/Cmd + 滚轮缩放；3D 拖动旋转、滚轮缩放；回车打开所选节点",
  nodeGraphRelationSummary: "结构 {structure} · 链接 {links}",
  nodeGraphPerformance: "大型图谱性能", nodeGraphPerformanceDesc: "图谱很大时，会自动切换显示方式，让拖动和缩放更流畅。",
  nodeGraphCanvasThreshold: "Canvas 节点/边阈值", nodeGraphCanvasThresholdDesc: "当前范围的节点数或可见边数超过此值时使用 Canvas。范围：50–10000。",
  nodeGraphEdgeLimit: "链接概览边数", nodeGraphEdgeLimitDesc: "图谱很大时先少显示一些链接，避免挤成一团。节点层级仍会完整显示；选中节点后可以看见它的全部链接。",
  nodeGraphNumberInvalid: "请输入 {minimum} 到 {maximum} 之间的整数；无效输入不会保存。",
  nodeGraphFindNode: "查找节点",
  managementGuideTitle: "文件和节点有什么区别？", managementGuideStructure: "文件夹 A 和 A/A.md 构成完整节点；缺少一项显示“不完整”，插件不会自动补全。", managementGuideBoundary: "不管理内容仍能在 Obsidian 中访问，Folder Nodes 只是停止对它执行节点结构操作；并非隐藏或删除。", managementGuideActions: "“重命名文件”等操作只影响一个文件或文件夹；“重命名所在节点”等操作会处理整个节点。批量整理和属性迁移会先给你看预览，“健康检查”不会改动文件。",
  maintenance: "结构维护", health: "Folder Nodes 健康检查",
  batchOrganize: "批量整理不完整节点", previewOrganizePlan: "预览整理方案",
  scanningStructure: "正在扫描结构", scanningStructureDesc: "正在查找 Folder Nodes 管理的文件夹和笔记。扫描期间仍可正常使用 Obsidian。",
  scanningProperties: "正在扫描 Folder Nodes 属性", scanningPropertiesDesc: "正在检查节点属性是否需要迁移、是否有冲突或无效值。此步骤不会修改笔记。",
  scanningHealth: "正在检查 Folder Nodes 健康状态", scanningHealthDesc: "正在检查文件夹、节点笔记、属性和图标。检查不会修改任何文件。",
  batchOrganizeDesc: "扫描 Vault 受管理范围内的不完整节点。标记为“不管理”或匹配“不管理”规则的内容会被跳过；确认前不会修改任何文件。",
  propertyMigration: "迁移 Folder Nodes 属性", propertyMigrationDesc: "先查看旧属性将如何转换为 folder-nodes 列表，确认后才会写入。插件启动时不会自动迁移；遇到冲突或无效值会停止。",
  previewPropertyMigration: "预览属性迁移", propertyMigrationPreviewNotice: "请先更新所有设备上的 Folder Nodes。下列变更仅在确认后写入，并会在写入前重新检查。",
  propertiesScanned: "已扫描 Markdown 笔记", canonicalPropertyNotes: "使用当前 folder-nodes 格式", legacyPropertyNotes: "使用旧字段", redundantLegacyNotes: "新旧字段等价",
  propertyChanges: "可迁移的属性", propertyConflicts: "阻塞属性冲突", nonCanonicalProperties: "不符合 Folder Nodes 节点结构的笔记属性", invalidIcons: "无效的 icon 属性",
  noPropertyChanges: "没有需要迁移或报告的 Folder Nodes 属性。", applyPropertyMigration: "应用属性迁移", propertyMigrationComplete: "Folder Nodes 属性迁移已完成并验证。",
  structureMaintenance: "结构维护", structureMaintenanceDesc: "批量整理会先显示准确路径；健康检查始终只读。",
  maintenanceDesc: "先查看哪些文件会被创建或移动、哪些会跳过，以及哪些存在冲突。只有确认后才会修改文件。",
  maintenanceManagedDesc: "检查并预览结构修复；确认前不会修改 Vault。",
  reviewStructure: "检查结构", reviewChanges: "查看变更",
  healthDesc: "只读检查当前结构、Folder Nodes 属性和 icon 声明，不提供写入按钮。",
  createNode: "新建节点", newNote: "新建笔记", newFolder: "新建文件夹",
  nodeActions: "Folder Nodes 操作", nodeActionsFor: "{name} 的 Folder Nodes 操作",
  actionGroupOpen: "打开", actionGroupAppearance: "外观", actionGroupStructure: "结构", actionGroupManagement: "管理",
  hideNodeSubtree: "隐藏节点及其子树", setUnmanagedSubtree: "将文件夹子树设为不管理", deleteNodeSubtree: "删除节点及其子树",
  createChild: "创建子节点", createSelection: "从选中文字创建文件夹节点",
  contents: "打开节点内容视图", moveUp: "节点上移", moveDown: "节点下移",
  childOrderNatural: "子节点排序：按名称（切换为手动）", childOrderManual: "子节点排序：手动（恢复按名称）",
  rename: "重命名节点", delete: "删除节点", move: "移动节点", merge: "合并节点",
  renameCurrentNode: "重命名当前节点", moveContainingNode: "移动所在节点", mergeContainingNode: "合并所在节点", deleteContainingNode: "删除所在节点",
  language: "界面语言", languageDesc: "默认跟随 Obsidian 的界面语言，也可以在下方手动选择。切换语言只会改变 Folder Nodes 的界面，不会修改笔记、文件名或节点属性。", auto: "跟随 Obsidian",
  chinese: "简体中文", english: "English", iconInheritance: "图标继承",
  iconInheritanceDesc: "当前节点没有可用图标时，使用最近一个有图标的上级节点的图标。",
  emojiFont: "Emoji 字体", systemDefault: "系统默认",
  emojiFontDesc: "仅列出本机已安装的受支持彩色 Emoji 字体；所选字体不可用时自动回退到系统字体。",
  detectingFonts: "正在检测本机字体…", fontUnavailable: "不可用", emojiFontUnavailable: "当前选择在本机不可用，现已使用系统默认。",
  redetectFonts: "重新检测本机字体", emojiFontPreview: "Emoji 字体预览",
  enableHomepage: "启用主页", enableHomepageDesc: "将仓库根目录下与仓库同名的 Markdown 笔记作为主页。例如，仓库名为“知识库”时，主页为“知识库.md”。",
  openHomepage: "打开主页", openHomepageDesc: "打开与仓库同名的主页笔记。节点内容视图也会显示主页按钮。",
  openHomepageOnStartup: "启动时打开主页", openHomepageOnStartupDesc: "打开仓库后，自动打开主页。",
  homepageDisabled: "主页尚未启用。", homepageMissing: "尚未创建主页笔记。可在文件列表或批量整理中创建。",
  explorerIconPosition: "文件列表图标位置", explorerIconPositionDesc: "自定义节点图标可显示在名称之前、之后或隐藏；隐藏时仍保留默认节点标识。",
  beforeName: "名称之前", afterName: "名称之后", hidden: "隐藏",
  showIconInNoteTitle: "在节点笔记标题前显示图标", showIconInNoteTitleDesc: "仅在同名节点笔记的行内标题前显示节点图标，不修改标题文字。",
  iconDistinctionTitle: "属性图标与文件名对比", iconDistinctionDesc: "icon 属性中的字符位于独立固定图标位，并通过字重、大小和颜色与文件名区分；文件名开头的相同字符仍是普通文字。",
  iconFromProperty: "来自 icon 属性", characterInFilename: "文件名中的字符",
  aliases: "创建节点时添加别名（aliases）", aliasesDesc: "从选中文字创建节点时，将选中文字写入新笔记的 aliases 属性。从 [[a|b]] 创建时，写入链接的显示文字 b。",
  prefix: "前缀", suffix: "后缀", enabled: "启用", source: "来源", separator: "连接符",
  customText: "自定义文本", currentFile: "当前文件名", currentNode: "当前文件夹节点",
  currentHeading: "当前标题", timestamp: "时间戳", timestampFormat: "时间戳格式",
  timestampFormatDesc: "使用 Obsidian/Moment 格式，例如 YYYY-MM-DD 或 HHmmss", invalidTimestampFormat: "时间戳格式无效，请使用 Obsidian/Moment 格式。", preview: "预览", create: "创建",
  cancel: "取消", confirm: "确认", moveToTrash: "移到回收站", nodeContents: "节点内容",
  contentView: "内容视图", contentViewDesc: "自定义节点内容视图中的相册和文件展示行为。",
  albumCopyFormat: "复制图片格式", albumCopyFormatDesc: "从相册复制全部图片时使用的 Obsidian 链接格式。",
  albumCopyEmbed: "嵌入图片", albumCopyLink: "普通链接",
  albumCopyBlankLines: "图片之间添加空行", albumCopyBlankLinesDesc: "开启后，每张图片链接之间额外保留一个空行。",
  albumSort: "相册排序", albumSortVault: "默认顺序", albumSortName: "名称", albumSortCreated: "创建时间", albumSortModified: "修改时间",
  albumSortAscending: "升序", albumSortDescending: "降序", copyAlbumImageLinks: "复制全部图片链接", noAlbumImagesToCopy: "当前相册没有可复制的图片。", albumImageLinksCopied: "已复制 {count} 张图片的链接。",
  nodes: "节点", album: "相册", files: "文件", filesAndFolders: "文件与文件夹", emptyNodeContents: "当前节点还没有子节点、相册或文件。", video: "视频", openParent: "打开父节点", nodePath: "节点路径",
  needsRepair: "待修复", incompleteNode: "不完整节点", incompleteStatus: "不完整", missingNodeNote: "缺少同名节点笔记", missingNoteShort: "不完整节点", missingNodeFolder: "缺少同名文件夹", nodeConflict: "同名节点已存在", conflictStatus: "冲突", unmanagedDetail: "此项目不由 Folder Nodes 管理",
  unmanaged: "不管理", unmanagedFolder: "不管理的文件夹", folderType: "文件夹", exempt: "不管理", unreferenced: "未被任何笔记引用",
  noCurrentNode: "打开文件夹节点中的笔记以查看其内容。", showMore: "再显示 {count} 项",
  selectContent: "选择内容", finishSelection: "完成选择", selectedCount: "已选 {count} 项",
  targetNoteValue: "目标笔记：{name}", noActiveEditor: "请打开 Markdown 笔记并切换到编辑模式，再插入所选内容。",
  contentInsertUnconfirmed: "无法确认插入结果。已保留所选内容，请先检查笔记，再决定是否重试。",
  insertSelected: "插入所选内容", insertAsLinks: "全部作为链接插入", copySelectedLinks: "复制所选链接",
  clearSelection: "清除选择", selectedLinksCopied: "已复制 {count} 个链接。", reorderNode: "调整 {name} 的同级顺序",
  open: "打开", openCurrentNodeNote: "打开当前节点笔记", openNewTab: "在新标签页中打开", revealInExplorer: "在文件列表中显示",
  copyLink: "复制链接", copiedLink: "已复制链接。", renameFile: "重命名文件", moveFile: "移动文件",
  deleteFile: "删除文件", setAsVisual: "设为当前节点图标", moreActions: "{name} 的更多操作",
  revealUnavailable: "当前无法在文件列表中定位此项目。",
  createMissingNodeNote: "创建缺失的节点笔记", convertToNode: "转换为文件夹节点", useAsNodeNote: "用作当前节点笔记",
  renameFolderToMatch: "重命名文件夹以匹配", keepAsLeafNote: "不管理此 Markdown 文件",
  setUnmanaged: "设为不管理", manageAgain: "纳入管理", unmanagedByRule: "此项目由名称规则或上级文件夹设为不管理；请在设置中调整对应规则。", unmanageFolderConfirm: "文件夹 {path} 及其完整子树将不再作为节点管理。",
  clearIcon: "清除图标", editVisual: "设置节点图标", visualValue: "icon 属性",
  visualValueDesc: "按顺序添加 Vault 图片 WikiLink、Lucide、单个文字或 Emoji；color: 为文字/Lucide 着色，并在其他基础候选都失败时回退为色标。可排序并实时预览；所有候选都能识别后才可保存。",
  visualCandidate: "图标候选", addCandidate: "添加候选", moveCandidateUp: "候选上移", moveCandidateDown: "候选下移", removeCandidate: "移除候选",
  explorerPreview: "文件列表", contentsPreview: "节点内容",
  visualUnknownItems: "有 {count} 个候选无法识别。请修改或移除后再保存；原笔记尚未更改。", visualExtraColors: "已保留 {count} 个额外颜色；使用第一个有效颜色。",
  iconGuideTitle: "如何设置节点图标",
  iconGuideIntro: "在文件列表中右键节点，选择“设置节点图标”；也可以直接编辑节点笔记的 icon 属性。",
  iconPropertyExampleLabel: "属性示例",
  iconGuideFormatTitle: "图标格式",
  iconGuideFormats: "icon 属性接受单段文本或一层文本列表。可以填写库内图片链接、lucide: 图标名、一个文字字符或一个 Emoji。",
  iconGuideOrderTitle: "选用顺序",
  iconGuideOrder: "按列表顺序尝试候选项，使用第一个能显示的图标。图片缺失时会继续尝试下一项。",
  iconGuideColorTitle: "颜色与清除",
  iconColorBehavior: "第一个有效的 color: 值为文字或 Lucide 图标着色，图片和 Emoji 保持原样。如果所有图标都无法显示，颜色会显示为居中的实心圆点。清空 icon 属性即可移除当前笔记的图标。",
  iconGuideRootNote: "根节点行固定使用主页图标，不受 icon 属性影响。",
  creationGuideTitle: "创建节点时会发生什么",
  creationGuideSelection: "从选中文字创建节点时，选中文字会用作节点名称和笔记正文。开启添加别名后，还会写入 aliases 属性。",
  creationGuideAliasResult: "，开启添加别名后还会将 b 写入 aliases 属性",
  creationGuideScope: "仅适用于 Folder Nodes 已管理的范围；忽略和豁免路径仍由 Obsidian 处理。",
  selectionPreview: "从选中文字创建文件夹节点", creationLocation: "创建位置", newNode: "新节点",
  createNodesFromLinks: "打开未创建的链接时创建文件夹节点",
  createNodesFromLinksDesc: "默认关闭。开启后，在受管理范围内打开未创建的链接会生成文件夹和同名笔记。编辑链接文字不会创建文件。若 Chrono Notes 也启用了链接创建，匹配的周期链接优先交由它处理。",
  confirmSelectionCreation: "创建前确认",
  confirmSelectionCreationDesc: "从选中文字创建节点前，先确认保存位置、名称和别名（aliases）。关闭后直接创建，仍会检查名称冲突和选中文字是否发生变化。",
  selectionCrossesTableCells: "选区跨越了 Markdown 表格的单元格或行；为避免破坏表格，本次未创建节点。",
  selectionTableSyntax: "请选择表格单元格内的文字。当前选区包含 Markdown 表格的结构标记。",
  aliasValue: "别名（aliases）", aliasNone: "不添加", reloadLanguage: "界面语言已更新。",
  leafMarkdown: "尚未组成节点的 Markdown", missingNotes: "缺失节点笔记", foldersMissingNodeNotes: "缺少节点笔记的文件夹", conflicts: "阻塞冲突",
  leafExemptions: "不管理的 Markdown 文件", leafExemptionsDesc: "匹配的 Markdown 只显示为文件，不作为节点，也不要求创建同名文件夹。默认包含路径 AGENTS.md、CLAUDE.md，以及名称以 . 或 _ 开头的规则。",
  folderExemptions: "不管理的文件夹", folderExemptionsDesc: "匹配的文件夹及其完整子树不作为节点管理，也不参与批量整理。默认名称开头规则为 .、_；Vault 配置目录、.git、.trash 始终受系统保护。",
  addExemption: "添加路径", addLeafExemption: "添加 Markdown 文件路径", addFolderExemption: "添加文件夹路径",
  leafPrefixRules: "Markdown 名称开头", leafPrefixRulesDesc: "匹配任意层级的 Markdown 文件名开头。",
  folderPrefixRules: "文件夹名称开头", folderPrefixRulesDesc: "匹配任意层级中以指定文字开头的文件夹。例如填写 _ 可匹配 _模板 和 _归档。",
  addRule: "添加规则", addRuleDesc: "可添加一个指定路径，或添加适用于任意层级的名称开头规则。",
  addPathRule: "添加路径", exactPathRule: "指定路径", namePrefixRule: "名称开头规则", nameStartRule: "名称开头规则", nameStartsWith: "名称以“{prefix}”开头",
  addPrefixRule: "添加名称开头规则", addNameStartRule: "添加名称开头规则", addLeafPrefix: "添加 Markdown 名称开头规则", addFolderPrefix: "添加文件夹名称开头规则",
  noPrefixRules: "暂无名称开头规则。", noExemptions: "暂无指定路径。", noUnmanagedRules: "暂无不管理规则。", add: "添加", remove: "移除",
  skippedLeafNotes: "不管理的 Markdown 文件", skippedFolders: "不管理的文件夹",
  createNodeNotes: "将创建的节点笔记", moveLeafNotes: "将移动的叶子 Markdown", noChanges: "没有需要应用的结构变更。",
  applyChanges: "应用变更", readOnlyHealth: "这是只读检查；此窗口不会修改 Vault。",
  healthSummary: "Folder Nodes 健康状态", root: "根节点", node: "文件夹节点", visualInherited: "继承自 {name}",
  sampleSelection: "选中文字",
  errorPathExists: "目标已存在：{path}", errorInvalidMove: "节点不能移动或合并到自身或后代节点。",
  errorRootCannotHide: "根节点不能隐藏。", errorRootCannotRename: "根节点不能重命名。", errorRootCannotDelete: "根节点不能删除。", errorRootCannotMove: "根节点不能移动。",
  errorFolderUnmanaged: "此文件夹当前设为不管理：{path}", errorMultipleCanonicalNotes: "此文件夹中存在多个同名节点笔记：{path}",
  errorCompleteParentRequired: "只有完整的父节点才能切换子节点排序。", errorNodePathRequired: "请输入节点路径。",
  errorTargetFolderUnknown: "找不到目标文件夹：{path}", errorTargetNotComplete: "目标不是完整的文件夹节点：{path}", errorSourceNodeChanged: "节点结构已变化，请重新执行操作。",
  errorUnmanagedMerge: "设为不管理的文件夹不能作为文件夹节点合并。",
  errorMergeNoteOpen: "请先保存并关闭来源与目标节点笔记的所有标签页，再从文件列表重试合并：{path}",
  errorStructuralNoteMultipleEditors: "笔记「{path}」已在多个标签页打开。请只保留一个标签页，然后重试。",
  errorOrderingEditorConflict: "笔记「{path}」在不同标签页的节点排序属性不一致。请统一排序属性后重试。",
  errorSelectionSourceChanged: "创建过程中来源笔记已变化，创建已停止。", errorSelectionTableChanged: "创建过程中表格结构已变化，创建已停止。", errorSelectionEditorChanged: "创建过程中来源编辑器已变化，创建已停止。",
  errorClipboardWindowUnavailable: "此窗口的剪贴板不可用。请重新打开节点内容视图后重试。",
  errorSelectionLinkNotApplied: "无法确认编辑器已将选中内容替换为链接。",
  errorSelectionWikiLinkLabelUnsafe: "所选文字无法安全用 WikiLink 表示；可切换 Obsidian 的 Markdown 链接格式后重试。",
  errorMissingNote: "缺少节点笔记：{path}", errorMergeConflict: "合并冲突：{detail}",
  errorMigrationConflict: "迁移存在阻塞冲突。", errorSelectionChanged: "创建过程中选区已改变，创建已停止。",
  errorHiddenGap: "请先临时显示隐藏节点，再选择精确排序位置。",
  errorUnknownTarget: "找不到目标节点：{path}", errorManualOrderRequired: "当前父节点按名称排序。请先将“子节点排序”切换为手动，再精确调整同级位置。", errorStalePlacement: "节点结构已变化，请重新拖动。", errorInvalidDropTarget: "此处不是有效的同级放置位置，请选择其他位置。", errorGeneric: "无法安全完成此次操作：{message}",
  reconcileErrorsSummary: "自动结构同步有 {count} 项未完成：{message}",
};

const en: typeof zh = {
  "showEarlierTabs": "Show earlier tabs",
  "showMoreTabs": "Show more tabs",
  finalNodeName: "Final node name",
  deleteFileConfirm: "Delete the file “{path}” using Obsidian’s deletion setting. If set to permanently delete, it cannot be restored from the trash.",
  deleteNodeConfirm: "Delete the entire node folder “{path}”, including its Node Note, all subfolders and files, using Obsidian’s deletion setting. If set to permanently delete, it cannot be restored from the trash.",
  "viewManagementRules": "View management rules",
  "errorCreatedFileOpen": "Kept {path} because it is open in a Markdown pane. Save and review the note before removing it yourself.",
  "errorCreatedNodeRetained": "Automatic cleanup stopped. Remaining artifacts: {paths}. Reason: {reason}",
  "helpAndSupport": "Help and support",
  "userGuide": "User guide",
  "reportIssue": "Report an issue",
  settings: "Folder Nodes settings", general: "General", management: "Management", homepage: "Homepage", icons: "Icons & appearance", naming: "Selection & naming", nodeGraph: "Node Graph",
  openNodeGraph: "Open Node Graph", openInNodeGraph: "Open in Node Graph", openSubtreeNodeGraph: "Open subtree Node Graph", openLocalNodeGraph: "Open local Node Graph", nodeGraphDisabled: "Node Graph is disabled in settings.", noVisibleGraphNode: "The current note is not in a visible Folder Node.",
  applyHiddenNodes: "Apply hidden markers", applyHiddenNodesDesc: "When enabled, nodes whose folder-nodes list contains hidden=true, together with their subtrees, are omitted from File Explorer, Node Contents, and Node Graph. Turning this off shows them without deleting markers.",
  hideNode: "Hide node", unhideNode: "Unhide node", hiddenNode: "Hidden", hiddenNodeDetail: "This node and its subtree are hidden", hiddenByNode: "Hidden by {path}",
  showHiddenNodesThisSession: "Temporarily show hidden nodes", hideHiddenNodesThisSession: "Hide hidden nodes again", hiddenAgainOnManage: "After it is managed again, this node will be hidden by the marker on {path}.",
  settingsReadOnly: "Settings are read-only", settingsReadOnlyDesc: "These settings were created by a newer Folder Nodes version (data version {stored}; this plugin supports through {current}). Update the plugin before editing. Existing data.json was not rewritten.",
  settingsSavePending: "Settings have not been saved", settingsSavePendingDesc: "The latest settings changes remain in this session, but writing data.json failed. Retry the save.", retrySettingsSave: "Retry save",
  nodeGraphRulesRemoved: "Legacy graph rules removed: {count}. Notes were left unchanged. The hidden=true marker on a node note now controls visibility.",
  enableNodeGraph: "Enable Node Graph", enableNodeGraphDesc: "Enable the dedicated Folder Node graph view, commands, and context-menu entries. Turning it off closes open graphs and releases rendering resources.",
  nodeGraphDisabledDesc: "Node Graph is disabled. Other Folder Nodes features remain available.",
  nodeGraphDefaults: "Default view", nodeGraphDefaultsDesc: "New Node Graph views use these defaults. Open views keep their current scope, focus, dimension, and links toggle.",
  nodeGraphDefaultDimension: "Default dimension",
  allowNodeReparenting: "Allow drag-and-drop to change node hierarchy", allowNodeReparentingDesc: "When enabled, the desktop 2D Node Graph can move a node under another parent in Rearrange nodes mode. Off by default. Same-parent sorting and menu moves stay available.",
  nodeGraphRearrange: "Rearrange nodes", nodeGraphReparentPreview: "Move {source} to {destination}?",
  nodeGraphLayoutDirection: "2D layout direction", nodeGraphLayoutDirectionDesc: "Left to right keeps readable horizontal cards in a mind-map hierarchy while links can still cross levels and branches.",
  nodeGraphLeftToRight: "Left to right", nodeGraphTopToBottom: "Top to bottom",
  nodeGraphShowLinks: "Show links",
  nodeGraphClearSearch: "Clear graph search",
  nodeGraphScope: "Graph scope", nodeGraphGlobalScope: "Global", nodeGraphSubtreeScope: "Subtree", nodeGraphLocalScope: "Local",
  nodeGraphScopePrefix: "Current scope: ", nodeGraphBoundaryNode: "Linked neighbor outside the selected scope",
  nodeGraphReturnGlobal: "Return to global", nodeGraphViewSubtree: "View subtree", nodeGraphViewLocal: "View local graph",
  nodeGraphSubtreeStatus: "Current scope: {name}'s subtree", nodeGraphLocalStatus: "Current scope: {name}'s local graph",
  nodeGraphSubtreeTarget: "View {name}'s subtree", nodeGraphLocalTarget: "View {name}'s local graph",
  nodeGraphAlreadySubtree: "Already showing {name}'s subtree", nodeGraphAlreadyLocal: "Already showing {name}'s local graph",
  nodeGraphExpandBranch: "Expand this branch", nodeGraphCollapseBranch: "Collapse this branch",
  nodeGraphGlobalScopeTooltip: "Browse the Folder Node structure across the Vault.",
  nodeGraphSubtreeScopeTooltip: "Browse only the current node and its descendants. Select a node first.",
  nodeGraphLocalScopeTooltip: "Show the current node's parent context, progressively expandable subtree, and linked neighbors when enabled. Select a node first.",
  nodeGraphSelectNodeFirst: "Select a node first.",
  nodeGraphExpandRange: "Expand range", nodeGraphExpandRangeTooltip: "Set how many levels to expand downward from the current scope anchor.",
  nodeGraphExpandOneLevel: "Expand next level", nodeGraphExpandTwoLevels: "Expand 2 levels", nodeGraphExpandThreeLevels: "Expand 3 levels",
  nodeGraphExpandAll: "Expand all", nodeGraphCollapseToLevelOne: "Collapse to level 1",
  nodeGraphToggleBranch: "Hold Alt to toggle the complete branch",
  nodeGraphExpandChildren: "Expand direct children", nodeGraphCollapseChildren: "Collapse direct children", nodeGraphActionCount: "{action} ({count})",
  nodeGraphExpandAllGlobal: "Expand the entire global scope (nodes: {count})", nodeGraphExpandAllSubtree: "Expand the entire subtree (nodes: {count})", nodeGraphExpandAllLocal: "Expand the entire local scope (nodes: {count})",
  nodeGraphNoLinks: "No visible links in the current scope", nodeGraphVisibleLinks: "Visible links: {count}",
  nodeGraphDimension: "Graph dimension", nodeGraphFitGraph: "Fit graph",
  nodeGraphZoomIn: "Zoom in", nodeGraphZoomOut: "Zoom out", nodeGraphResetZoom: "Reset zoom to 100%",
  nodeGraphZoomLevel: "Zoom {percent}%; click to reset to 100%", nodeGraphViewportHelp: "2D: drag or wheel to pan; Ctrl/Cmd + wheel to zoom. 3D: drag to rotate, Shift + drag to pan, and wheel to zoom. Use + / − to zoom and 0 to fit.",
  nodeGraphShowLinksTooltip: "Overlay links between canonical Node Notes on the structure graph.",
  nodeGraphLargeGraphAria: "Large Node Graph; in 2D drag or wheel to pan and Ctrl/Cmd + wheel to zoom; in 3D drag to rotate and wheel to zoom; press Enter to open the selected node",
  nodeGraphRelationSummary: "Structure {structure} · Links {links}",
  nodeGraphPerformance: "Large graph performance", nodeGraphPerformanceDesc: "For larger graphs, Folder Nodes switches to Canvas so the view stays responsive.",
  nodeGraphCanvasThreshold: "Canvas node/edge threshold", nodeGraphCanvasThresholdDesc: "Use Canvas when the current scope has more nodes or visible edges than this value. Range: 50–10000.",
  nodeGraphEdgeLimit: "Link overview edge limit", nodeGraphEdgeLimitDesc: "On large graphs, show fewer links at first to keep them readable. The complete node hierarchy stays visible; selecting a node shows all its links.",
  nodeGraphNumberInvalid: "Enter a whole number from {minimum} to {maximum}; invalid input is not saved.",
  nodeGraphFindNode: "Find node",
  managementGuideTitle: "How do files and nodes differ?", managementGuideStructure: "Folder A and A/A.md form a complete node; a missing part shows Incomplete and is not created automatically.", managementGuideBoundary: "Unmanaged items stay available in Obsidian. Folder Nodes stops structural node actions there; it does not hide or delete them.", managementGuideActions: "Actions such as Rename file change one file or folder. Actions such as Rename containing node change the whole node. Bulk organization and property migration show a preview first; Check health never edits files.",
  maintenance: "Structure maintenance", health: "Check Folder Nodes health",
  batchOrganize: "Organize incomplete nodes", previewOrganizePlan: "Preview organization plan",
  scanningStructure: "Scanning structure", scanningStructureDesc: "Inventorying the managed scope in batches. Obsidian remains responsive during the scan.",
  scanningProperties: "Scanning Folder Nodes properties", scanningPropertiesDesc: "Checking old and new properties, conflicts, and invalid values without changing the Vault. Obsidian remains responsive during the scan.",
  scanningHealth: "Checking Folder Nodes health", scanningHealthDesc: "Checking structure, properties, and icon declarations in parallel without changing the Vault.",
  batchOrganizeDesc: "Scan incomplete nodes in the managed Vault scope. Items marked Unmanaged or matched by an unmanaged rule are skipped. No file changes before confirmation.",
  propertyMigration: "Migrate Folder Nodes properties", propertyMigrationDesc: "Preview converting the published legacy fields into one folder-nodes list. Migration never runs at startup, and conflicts or invalid values block writes.",
  previewPropertyMigration: "Preview property migration", propertyMigrationPreviewNotice: "Update Folder Nodes on every device first. These changes are written only after confirmation and are rechecked before writing.",
  propertiesScanned: "Markdown notes scanned", canonicalPropertyNotes: "Using current folder-nodes format", legacyPropertyNotes: "Using legacy fields", redundantLegacyNotes: "Equivalent old and new fields",
  propertyChanges: "Migratable properties", propertyConflicts: "Blocking property conflicts", nonCanonicalProperties: "Properties on notes outside the Folder Nodes structure", invalidIcons: "Invalid icon declarations",
  noPropertyChanges: "No Folder Nodes properties need migration or reporting.", applyPropertyMigration: "Apply property migration", propertyMigrationComplete: "Folder Nodes property migration completed and was verified.",
  structureMaintenance: "Structure maintenance", structureMaintenanceDesc: "Bulk organization previews exact paths first; health checks are always read-only.",
  maintenanceDesc: "Preview the exact paths that will be created, moved, skipped, or blocked. Nothing changes before confirmation.",
  maintenanceManagedDesc: "Inspect and preview structural repairs. Nothing changes before confirmation.",
  reviewStructure: "Check structure", reviewChanges: "Review changes",
  healthDesc: "Inspect the current structure, Folder Nodes properties, and icon declarations without offering a write action.",
  createNode: "New node", newNote: "New note", newFolder: "New folder",
  nodeActions: "Folder Nodes actions", nodeActionsFor: "Folder Nodes actions for {name}",
  actionGroupOpen: "Open", actionGroupAppearance: "Appearance", actionGroupStructure: "Structure", actionGroupManagement: "Management",
  hideNodeSubtree: "Hide node and subtree", setUnmanagedSubtree: "Set folder subtree as unmanaged", deleteNodeSubtree: "Delete node and subtree",
  createChild: "Create child node", createSelection: "Create Folder Node from selection",
  contents: "Open node contents", moveUp: "Move node up", moveDown: "Move node down",
  childOrderNatural: "Child order: Name (switch to manual)", childOrderManual: "Child order: Manual (restore name order)",
  rename: "Rename node", delete: "Delete node", move: "Move node", merge: "Merge node",
  renameCurrentNode: "Rename current node", moveContainingNode: "Move containing node", mergeContainingNode: "Merge containing node", deleteContainingNode: "Delete containing node",
  language: "Interface language", languageDesc: "Use Obsidian’s interface language or choose one below. Switching languages changes only the Folder Nodes interface, not notes, filenames, or node properties.", auto: "Follow Obsidian",
  chinese: "简体中文", english: "English", iconInheritance: "Icon inheritance",
  iconInheritanceDesc: "Use the nearest ancestor icon when the current node has no valid icon.",
  emojiFont: "Emoji font", systemDefault: "System default",
  emojiFontDesc: "Only supported color Emoji fonts installed on this device are listed. An unavailable selection falls back to the system font.",
  detectingFonts: "Detecting local fonts…", fontUnavailable: "Unavailable", emojiFontUnavailable: "The current selection is unavailable on this device, so the system default is in use.",
  redetectFonts: "Detect local fonts again", emojiFontPreview: "Emoji font preview",
  enableHomepage: "Enable homepage", enableHomepageDesc: "Use the Markdown note in the vault root that has the same name as the vault. For example, a vault named Research uses Research.md.",
  openHomepage: "Open homepage", openHomepageDesc: "Open the root node's same-named Markdown. Node contents also shows a homepage button.",
  openHomepageOnStartup: "Open homepage on startup", openHomepageOnStartupDesc: "Open the homepage after Obsidian restores the Vault layout.",
  homepageDisabled: "Homepage is not enabled.", homepageMissing: "The root Node Note does not exist yet. Create it from File Explorer or bulk organization.",
  explorerIconPosition: "File Explorer icon position", explorerIconPositionDesc: "Show a custom node icon before or after the name, or hide it while retaining the default node marker.",
  beforeName: "Before name", afterName: "After name", hidden: "Hidden",
  showIconInNoteTitle: "Show icon before Node Note title", showIconInNoteTitleDesc: "Show the node icon before the inline title of its same-named Node Note without changing the title text.",
  iconDistinctionTitle: "Property icon versus file name", iconDistinctionDesc: "A character from the icon property occupies a separate fixed slot and uses weight, size, and color to differ from a file name. The same character at the start of a file name remains plain text.",
  iconFromProperty: "From icon property", characterInFilename: "Character in file name",
  aliases: "Add aliases when creating nodes", aliasesDesc: "Selection creation uses the selected text; [[a|b]] creation uses the display text b.",
  prefix: "Prefix", suffix: "Suffix", enabled: "Enabled", source: "Source", separator: "Separator",
  customText: "Custom text", currentFile: "Current file name", currentNode: "Current Folder Node",
  currentHeading: "Current heading", timestamp: "Timestamp", timestampFormat: "Timestamp format",
  timestampFormatDesc: "Use Obsidian/Moment format, for example YYYY-MM-DD or HHmmss", invalidTimestampFormat: "Invalid timestamp format. Use an Obsidian/Moment format.", preview: "Preview", create: "Create",
  cancel: "Cancel", confirm: "Confirm", moveToTrash: "Move to trash", nodeContents: "Node contents",
  contentView: "Content view", contentViewDesc: "Customize album and file presentation in the node contents view.",
  albumCopyFormat: "Image link format", albumCopyFormatDesc: "Choose the Obsidian link format used when copying all images from an album.",
  albumCopyEmbed: "Embed images", albumCopyLink: "Regular links",
  albumCopyBlankLines: "Add blank lines between images", albumCopyBlankLinesDesc: "Insert one blank line between each copied image link.",
  albumSort: "Album sorting", albumSortVault: "Default order", albumSortName: "Name", albumSortCreated: "Creation time", albumSortModified: "Modification time",
  albumSortAscending: "Ascending", albumSortDescending: "Descending", copyAlbumImageLinks: "Copy all image links", noAlbumImagesToCopy: "There are no images to copy in this album.", albumImageLinksCopied: "Copied links for {count} images.",
  nodes: "Nodes", album: "Album", files: "Files", filesAndFolders: "Files & folders", emptyNodeContents: "This node has no child nodes, album items, or files yet.", video: "Video", openParent: "Open parent node", nodePath: "Node path",
  needsRepair: "Needs repair", incompleteNode: "Incomplete node", incompleteStatus: "Incomplete", missingNodeNote: "Missing same-named Node Note", missingNoteShort: "Incomplete node", missingNodeFolder: "Missing same-named folder", nodeConflict: "Same-named node already exists", conflictStatus: "Conflict", unmanagedDetail: "This item is not managed by Folder Nodes",
  unmanaged: "Unmanaged", unmanagedFolder: "Unmanaged folder", folderType: "Folder", exempt: "Unmanaged", unreferenced: "Not referenced by any note",
  noCurrentNode: "Open a note inside a Folder Node to view its contents.", showMore: "Show {count} more",
  selectContent: "Select content", finishSelection: "Finish selection", selectedCount: "{count} selected",
  targetNoteValue: "Target note: {name}", noActiveEditor: "Open a Markdown note in editing mode to insert the selected content.",
  contentInsertUnconfirmed: "Could not confirm the insertion. Your selection is kept; check the note before retrying.",
  insertSelected: "Insert selected", insertAsLinks: "Insert all as links", copySelectedLinks: "Copy selected links",
  clearSelection: "Clear selection", selectedLinksCopied: "Links copied: {count}.", reorderNode: "Reorder {name} among its siblings",
  open: "Open", openCurrentNodeNote: "Open current Node Note", openNewTab: "Open in new tab", revealInExplorer: "Reveal in File Explorer",
  copyLink: "Copy link", copiedLink: "Link copied.", renameFile: "Rename file", moveFile: "Move file",
  deleteFile: "Delete file", setAsVisual: "Use as current node icon", moreActions: "More actions for {name}",
  revealUnavailable: "This item cannot currently be revealed in File Explorer.",
  createMissingNodeNote: "Create missing Node Note", convertToNode: "Convert to Folder Node", useAsNodeNote: "Use as current Node Note",
  renameFolderToMatch: "Rename folder to match", keepAsLeafNote: "Do not manage this Markdown file",
  setUnmanaged: "Set as unmanaged", manageAgain: "Manage again", unmanagedByRule: "This item is unmanaged by a name rule or parent folder. Change the matching rule in settings.", unmanageFolderConfirm: "Folder {path} and its complete subtree will no longer be managed as nodes.",
  clearIcon: "Clear icon", editVisual: "Set node icon", visualValue: "icon property",
  visualValueDesc: "Add Vault image wikilinks, Lucide icons, one-character glyphs, or emoji in order. color: colors glyphs/Lucide or becomes the fallback swatch when every base fails. Reorder and preview live. Every candidate must be recognized before saving.",
  visualCandidate: "Icon candidate", addCandidate: "Add candidate", moveCandidateUp: "Move candidate up", moveCandidateDown: "Move candidate down", removeCandidate: "Remove candidate",
  explorerPreview: "File Explorer", contentsPreview: "Node contents",
  visualUnknownItems: "Unrecognized icon candidates: {count}. Edit or remove them before saving. The note is unchanged.", visualExtraColors: "Extra colors kept: {count}. The first valid color is used.",
  iconGuideTitle: "How to set a node icon",
  iconGuideIntro: "Right-click a node in File Explorer and choose “Set node icon”, or edit the icon property in the Node Note directly.",
  iconPropertyExampleLabel: "Property example",
  iconGuideFormatTitle: "Icon format",
  iconGuideFormats: "Use a text value or a flat list of text values in the icon property. Entries can be a Vault image link, a lucide: icon name, one character, or an emoji.",
  iconGuideOrderTitle: "Selection order",
  iconGuideOrder: "Entries are tried in list order. The first icon that can be displayed is used. If an image is missing, the next entry is tried.",
  iconGuideColorTitle: "Color and clearing",
  iconColorBehavior: "The first valid color: value colors a character or Lucide icon. Images and emoji keep their appearance. When no icon can be displayed, the color appears as a centered solid dot. Empty the icon property to remove the note’s icon.",
  iconGuideRootNote: "The root node row always uses the homepage icon and is not affected by the icon property.",
  creationGuideTitle: "What happens when a Node is created",
  creationGuideSelection: "Selected text becomes the node name and note body. If you enable aliases, the same text also goes into the aliases property.",
  creationGuideAliasResult: "; writes b when aliases are enabled",
  creationGuideScope: "This applies only within the Folder Nodes managed scope; ignored and exempt paths remain under Obsidian's control.",
  selectionPreview: "Create Folder Node from selection", creationLocation: "Create in", newNode: "New node",
  createNodesFromLinks: "Create folder nodes when opening missing links",
  createNodesFromLinksDesc: "Off by default. Opening a missing link in managed scope creates a folder and its same-named note. Editing the link text creates nothing. Matching periodic links are handled by Chrono Notes when its link creation is enabled.",
  confirmSelectionCreation: "Confirm before creating",
  confirmSelectionCreationDesc: "Preview the location, name, and aliases before creating a node from selected text. Turn off to create directly; conflicts and selection changes are still checked.",
  selectionCrossesTableCells: "The selection crosses Markdown table cells or rows. No node was created, to keep the table intact.",
  selectionTableSyntax: "Select text inside a table cell. The selection includes Markdown table syntax.",
  aliasValue: "Alias", aliasNone: "Do not add", reloadLanguage: "Interface language updated.",
  leafMarkdown: "Leaf Markdown", missingNotes: "Missing node notes", foldersMissingNodeNotes: "Folders missing a node note", conflicts: "Blocking conflicts",
  leafExemptions: "Unmanaged Markdown files", leafExemptionsDesc: "Matching Markdown appears only as files, not nodes, and does not require a same-named folder. Defaults include the AGENTS.md and CLAUDE.md paths, plus rules for names starting with . or _.",
  folderExemptions: "Unmanaged folders", folderExemptionsDesc: "Matching folders and their complete subtrees are not managed as nodes or included in bulk organization. Default name-start rules are . and _. The Vault configuration directory, .git, and .trash are always protected.",
  addExemption: "Add path", addLeafExemption: "Add Markdown file path", addFolderExemption: "Add folder path",
  leafPrefixRules: "Markdown name start", leafPrefixRulesDesc: "Matches the start of Markdown file names at any level.",
  folderPrefixRules: "Folder name start", folderPrefixRulesDesc: "Matches the start of folder names in any path segment.",
  addRule: "Add rule", addRuleDesc: "Add one exact path or a name-start rule that applies at every level.",
  addPathRule: "Add path", exactPathRule: "Exact path", namePrefixRule: "Name-start rule", nameStartRule: "Name-start rule", nameStartsWith: "Name starts with “{prefix}”",
  addPrefixRule: "Add name-start rule", addNameStartRule: "Add name-start rule", addLeafPrefix: "Add Markdown name-start rule", addFolderPrefix: "Add folder name-start rule",
  noPrefixRules: "No name-start rules.", noExemptions: "No exact paths.", noUnmanagedRules: "No unmanaged rules.", add: "Add", remove: "Remove",
  skippedLeafNotes: "Unmanaged Markdown files", skippedFolders: "Unmanaged folders",
  createNodeNotes: "Node notes to create", moveLeafNotes: "Leaf Markdown to move", noChanges: "No structural changes need to be applied.",
  applyChanges: "Apply changes", readOnlyHealth: "This is a read-only check. This window cannot modify the Vault.",
  healthSummary: "Folder Nodes health", root: "Root", node: "Folder Node", visualInherited: "Inherited from {name}",
  sampleSelection: "Selected text",
  errorPathExists: "Target already exists: {path}", errorInvalidMove: "A node cannot be moved or merged into itself or a descendant.",
  errorRootCannotHide: "The Root node cannot be hidden.", errorRootCannotRename: "The Root node cannot be renamed.", errorRootCannotDelete: "The Root node cannot be deleted.", errorRootCannotMove: "The Root node cannot be moved.",
  errorFolderUnmanaged: "This folder is unmanaged: {path}", errorMultipleCanonicalNotes: "Multiple same-named Node Notes exist in this folder: {path}",
  errorCompleteParentRequired: "A complete parent node is required to change child ordering.", errorNodePathRequired: "Enter a node path.",
  errorTargetFolderUnknown: "Target folder not found: {path}", errorTargetNotComplete: "The target is not a complete Folder Node: {path}", errorSourceNodeChanged: "The node structure changed. Try the action again.",
  errorUnmanagedMerge: "An unmanaged folder cannot be merged as a Folder Node.",
  errorMergeNoteOpen: "Save and close all tabs for the source and target node notes, then retry merging from the file explorer: {path}",
  errorStructuralNoteMultipleEditors: "The note “{path}” is open in multiple tabs. Close the extra tabs, then try again.",
  errorOrderingEditorConflict: "Node ordering properties differ between tabs for “{path}”. Make them consistent and try again.",
  errorSelectionSourceChanged: "The source note changed during creation; creation stopped.", errorSelectionTableChanged: "The table structure changed during creation; creation stopped.", errorSelectionEditorChanged: "The source editor changed during creation; creation stopped.",
  errorClipboardWindowUnavailable: "The clipboard is unavailable in this window. Reopen Node Contents and try again.",
  errorSelectionLinkNotApplied: "Could not verify the link replacement in the editor.",
  errorSelectionWikiLinkLabelUnsafe: "The selected text cannot be represented safely as a WikiLink. Switch Obsidian to Markdown links and try again.",
  errorMissingNote: "Missing Node Note: {path}", errorMergeConflict: "Merge conflict: {detail}",
  errorMigrationConflict: "Migration contains blocking conflicts.", errorSelectionChanged: "The selection changed during creation; creation stopped.",
  errorHiddenGap: "Show hidden nodes for this session before choosing an exact position.",
  errorUnknownTarget: "Target node not found: {path}", errorManualOrderRequired: "This parent uses name order. Switch Child order to Manual before placing a node at an exact sibling position.", errorStalePlacement: "The node structure changed. Drag again to choose the current position.", errorInvalidDropTarget: "This is not a valid sibling drop position. Choose another position.", errorGeneric: "Could not complete this action safely: {message}",
  reconcileErrorsSummary: "Items still incomplete after automatic synchronization: {count}. {message}",
};

export type TranslationKey = keyof typeof zh;
let configuredLanguage: InterfaceLanguage = "auto";

export function setLanguage(language: InterfaceLanguage): void { configuredLanguage = language; }

export function resolvedLanguage(): AvailableInterfaceLocale {
  if (configuredLanguage !== "auto") return configuredLanguage;
  const tag = getLanguage().trim().replaceAll("_", "-").toLowerCase();
  const [primary, ...allSubtags] = tag.split("-");
  const extensionIndex = allSubtags.findIndex((part) => part.length === 1);
  const subtags = extensionIndex < 0 ? allSubtags : allSubtags.slice(0, extensionIndex);
  if (primary === "zh") {
    if (subtags.includes("hant")) return "zh-TW";
    if (subtags.includes("hans")) return "zh-CN";
    return subtags.some((part) => part === "tw" || part === "hk" || part === "mo") ? "zh-TW" : "zh-CN";
  }
  if (tag === "pt" || tag.startsWith("pt-")) return "pt-BR";
  return isInterfaceLanguage(primary) && primary !== "auto" ? primary : "en";
}

export function interfaceTextDirection(): "rtl" | "ltr" {
  return resolvedLanguage() === "ar" ? "rtl" : "ltr";
}

/** Coverage is verified for every locale; English is a defensive runtime fallback only. */
export function localeCoverage(locale: AvailableInterfaceLocale): { translated: number; total: number } {
  const values = locale === "en" ? en : locale === "zh-CN" ? zh : LANGUAGE_OVERRIDES[locale] ?? {};
  return { translated: Object.keys(values).length, total: Object.keys(en).length };
}

export function t(key: TranslationKey, values: Record<string, string | number> = {}): string {
  const locale = resolvedLanguage();
  const dictionary = locale === "zh-CN" ? zh : locale === "en" ? en : LANGUAGE_OVERRIDES[locale] ?? {};
  const template = dictionary[key] ?? en[key];
  return Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, () => String(value)),
    template,
  );
}

export function formatError(error: unknown): string {
  if (error instanceof AggregateError) return error.errors.map((cause: unknown) => formatError(cause)).join("\n");
  if (error instanceof FolderNodesError) {
    switch (error.code) {
      case "clipboard_window_unavailable": return t("errorClipboardWindowUnavailable");
      case "created_file_open": return t("errorCreatedFileOpen", error.values);
      case "created_node_retained": return t("errorCreatedNodeRetained", { ...error.values, reason: formatError(error.cause) });
      case "root_cannot_hide": return t("errorRootCannotHide");
      case "root_cannot_rename": return t("errorRootCannotRename");
      case "root_cannot_delete": return t("errorRootCannotDelete");
      case "root_cannot_move": return t("errorRootCannotMove");
      case "folder_unmanaged": return t("errorFolderUnmanaged", error.values);
      case "multiple_canonical_notes": return t("errorMultipleCanonicalNotes", error.values);
      case "complete_parent_required": return t("errorCompleteParentRequired");
      case "node_path_required": return t("errorNodePathRequired");
      case "target_folder_unknown": return t("errorTargetFolderUnknown", error.values);
      case "target_not_complete": return t("errorTargetNotComplete", error.values);
      case "source_node_changed": return t("errorSourceNodeChanged");
      case "unmanaged_merge": return t("errorUnmanagedMerge");
      case "merge_note_open": return t("errorMergeNoteOpen", error.values);
      case "structural_note_multiple_editors": return t("errorStructuralNoteMultipleEditors", error.values);
      case "ordering_editor_conflict": return t("errorOrderingEditorConflict", error.values);
      case "selection_changed": return t("errorSelectionChanged");
      case "selection_source_changed": return t("errorSelectionSourceChanged");
      case "selection_table_changed": return t("errorSelectionTableChanged");
      case "selection_editor_changed": return t("errorSelectionEditorChanged");
      case "selection_link_not_applied": return t("errorSelectionLinkNotApplied");
      case "selection_wikilink_label_unsafe": return t("errorSelectionWikiLinkLabelUnsafe");
    }
  }
  const message = error instanceof Error ? error.message : String(error);
  const pathExists = /^Path already exists:\s*(.+)$/u.exec(message)?.[1];
  if (pathExists !== undefined) return t("errorPathExists", { path: pathExists });
  if (/cannot be moved|cannot be merged/u.test(message)) return t("errorInvalidMove");
  const missing = /^(?:Missing canonical Node Note|Missing node note|Cannot update missing node note):\s*(.+)$/u.exec(message)?.[1];
  if (missing !== undefined) return t("errorMissingNote", { path: missing });
  const merge = /^Merge (?:property )?conflict:\s*(.+)$/u.exec(message)?.[1];
  if (merge !== undefined) return t("errorMergeConflict", { detail: merge });
  if (message === "Migration contains blocking conflicts") return t("errorMigrationConflict");
  if (message === "Selection changed after preview") return t("errorSelectionChanged");
  const target = /^Unknown target node:\s*(.+)$/u.exec(message)?.[1];
  if (target !== undefined) return t("errorUnknownTarget", { path: target });
  if (/^Enable manual child ordering before/u.test(message)) return t("errorManualOrderRequired");
  if (message === "The insertion position is stale; retry the drag") return t("errorStalePlacement");
  if (message === "invalid_drop_target") return t("errorInvalidDropTarget");
  return t("errorGeneric", { message });
}
