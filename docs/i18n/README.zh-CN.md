# Folder Nodes

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

让 Obsidian 的文件夹和同名笔记一起工作。例如 `A/` 和 `A/A.md` 组成一个文件夹节点；可以从它查看子节点、普通文件和节点关系，而不用替换 Obsidian 自带的文件列表。缺少其中一项时会显示**不完整**，由你决定补全还是设为不管理。

## 安装

### 社区插件

打开 **设置 → 第三方插件 → 浏览**，搜索 **Folder Nodes**，安装并启用。如果当前插件目录还没有上架，可使用下面的手动安装方式。

### 手动安装

从[最新版本](https://github.com/ZHYX91/obsidian-folder-nodes/releases/latest)下载 `folder-nodes-<version>.zip`，将压缩包内的 `folder-nodes` 文件夹放到 `Vault/.obsidian/plugins/`。也可以把同一版本的 `main.js`、`manifest.json` 和 `styles.css` 放到 `Vault/.obsidian/plugins/folder-nodes/`。重新加载 Obsidian 并启用插件。

### 升级

升级时只替换这三个文件，保留 `data.json` 以继续使用原有设置和“不管理”规则。

## 使用

### 先从一个节点开始

1. 在文件列表选择**新建节点**，输入名称 `Projects`。插件会创建文件夹和同名笔记 `Projects/Projects.md`。
2. 点击文件夹名称打开笔记。打开**节点内容**可以查看子节点、图片和普通文件。
3. 已有文件夹缺少同名笔记，或笔记缺少同名文件夹时，会显示**不完整**。需要管理的可以补全，其余可标记为**不管理**。

### 移动节点与调整顺序

桌面端可在**节点内容**中拖动卡片调整同级顺序。要插到指定子节点前后，请先将父节点的子节点排序设为**手动**。在**文件列表**中拖到其他文件夹可以更换父节点。Android 可用原生文件夹移动，或菜单中的**移动、上移、下移**。

在桌面二维图谱中打开**重组节点**，可以拖动卡片调整同一父节点下的手动排序。要移到另一文件夹，先启用**节点图谱 → 允许拖拽改变节点层级**（默认关闭），拖到新父节点中央，再确认目标路径。在任意图谱中选中可移动的节点，即可通过**移动节点**进行移动或手动排序。

Obsidian 原生的移动、删除作用于选中的文件或文件夹。若在笔记标签页操作整节点，请选标有**所在节点**的命令。完整节点的文件夹或笔记改名时，只要配对明确，另一方也会随之改名。

### 复制相册图片链接

在相册中用**相册排序**调整顺序。**复制全部图片链接**会按当前顺序复制所有图片，包括后面页面的图片。在**常规 → 内容视图**中可选择嵌入图片或普通链接，以及图片之间是否留空行。默认每行复制一张图片的嵌入链接，中间不留空行。子文件夹中的图片不在复制范围内。

### 合并节点之前

先保存并关闭所有正在编辑**来源与目标节点笔记，以及将要移动的 Markdown 子笔记**的标签页，再运行**合并节点**。操作会把来源文件夹下的内容移入目标文件夹、将来源节点笔记的正文追加到目标笔记，最后按 Obsidian 的删除设置移除来源文件夹。

合并前会检查 `../Reference.md` 等相对链接。若移动会改变指向，或有链接无法确定，请先处理提示的链接再重试。合并前给重要笔记留一份可恢复的副本，完成后检查链接和附件。若操作中止，插件会尝试撤销本次合并的改动。请保存自己的修改，并检查错误提示中列出的路径。

## 截图

### 节点内容

在同一个侧栏里打开子节点、图片、视频和普通文件。即使某些文件夹设为“不管理”，内容也仍然可以正常访问。

![Folder Nodes 侧栏显示子节点、媒体和不管理文件](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-contents-en.png)

[相册图片来源与许可](../assets/PHOTO-CREDITS.md)。

### 文件列表

继续使用 Obsidian 自带的文件列表。Folder Nodes 会增加根节点入口、提示文件夹有没有对应笔记，还能设置图标和同级节点顺序；原有文件和文件夹操作不受影响。

![Obsidian 文件列表显示 Root 眼睛与 Folder Nodes 状态标签](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-explorer-en.png)

### 节点图谱

使用“全局”查看所有受管理节点；使用“子树”只看所选节点及其下级；使用“局部”查看所选节点、父级和附近的链接关系。可以展开分支，也可以切换 2D 或 3D 视图。

![Folder Nodes 图谱显示展开的 Projects 子树](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-graph-en.png)

### 图标与外观

图标可以用库内图片、Lucide 图标、文字、表情符号或颜色。设置页会提前展示效果，也能看出图标和文件名里的普通字符有什么区别。

![Folder Nodes 图标与外观设置](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-settings-icons-en.png)

### 选区与命名设置示例

此示例展示命名和别名设置。当前页面还包含默认开启的**创建前确认**；从选中文字创建节点时，会打开独立的预览，供检查节点名称、存放位置和别名。选中文字会成为新笔记的正文。

![选区与命名设置示例](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-creation-en.png)

## 功能特性

- **从选中文字建节点。** 例如，确认名称为 `Trip` 后，所选文字会成为目标位置下 `Trip/Trip.md` 的正文，原笔记中这段文字会替换为指向新笔记的链接。默认先确认名称和位置。跨多个表格单元格的选区不能这样移动。
- **从未创建的链接建节点。** 在**选区与命名**开启相应选项后，在管理范围内打开未创建的 `[[a]]` 会创建 `a/a.md`。默认关闭。启用 Chrono Notes 的周期笔记链接创建功能时，匹配的链接由它处理。
- **浏览文件和引用。** 节点内容将子节点、相册和文件分别列出。GIF 使用静态缩略图；视频和音频不提供内嵌播放控件。图谱的**显示链接**可在文件夹层级上叠加引用。
- **隐藏或排除。** 隐藏的子树仍可用 Obsidian 搜索和快速切换打开。Root 旁的眼睛可在本次会话临时显示它们。设为不管理的内容仍可访问，插件会跳过相关结构操作。
- **检查与整理。** 健康检查只读。批量整理不完整节点或迁移旧属性时，先预览涉及的路径，再决定是否确认。

## 使用要求与兼容性

- Obsidian **1.12.7 或更高版本**。
- 支持桌面版和 Android 版 Obsidian。Android 使用菜单和原生移动文件夹，不使用 HTML5 拖放。
- iOS 兼容性尚未验证。
- 完整节点必须只有一个同名节点笔记；“不管理”规则定义 Folder Nodes 不执行结构操作的边界。

## 设置

- **常规**：界面语言、隐藏标记行为、可选 Root 主页，以及**内容视图**下的相册链接格式。
- **管理**：不管理 Markdown / 文件夹规则、批量整理、属性迁移和只读健康检查。默认不管理名称以 `.` 或 `_` 开头的 Markdown／文件夹，以及根目录的 `AGENTS.md`、`CLAUDE.md`；Vault 配置目录等受保护系统路径也不会被当成普通节点管理。
- **图标与外观**：图标继承、文件列表位置、笔记标题图标和 Emoji 字体。
- **选区与命名**：选区创建确认、aliases，以及可选的前缀/后缀来源和时间戳格式。
- **节点图谱**：是否启用、默认维度、2D 方向和大图阈值。

**跟随 Obsidian** 会根据 Obsidian 的界面语言自动选择已支持的语言，也可以手动选择界面语言。切换界面语言只影响 Folder Nodes 的文字和布局，不会修改笔记、文件名或节点属性。

## Folder Nodes 属性

Folder Nodes 只用一个名为 `folder-nodes` 的扁平 Obsidian 文本列表保存结构选项。默认值不写入；没有自定义设置时会删除整个属性。

```yaml
folder-nodes:
  - order=manual
  - rank=1024
  - hidden=true
```

- `order=manual`：让该父节点使用手动子节点排序。
- `rank=N`：保存子节点的手动顺序编号，通常无需手动修改。
- `hidden=true`：在文件列表、节点内容和节点图谱中隐藏此节点及它管理的下级节点。不会删除文件，也不会影响 Obsidian 搜索。

已经公开的旧字段 `folderNodeChildrenSort`、`folderNodeSiblingRank`、`folderNodeHidden` 会继续兼容读取。使用 **管理 → 迁移 Folder Nodes 属性** 可以先查看准确受影响的笔记。迁移前请先更新所有设备上的 Folder Nodes；插件启动时不会自动迁移笔记属性。

## icon 属性

`icon` 可以是一个字符串，也可以是扁平字符串列表：

```yaml
icon:
  - "[[Assets/project.svg]]"
  - "lucide:folder-tree"
  - 文
  - "color:#7c3aed"
```

Folder Nodes 会按顺序尝试基础候选。图片缺失时继续尝试下一项。第一个有效 `color:` 会为文字或 Lucide 图标着色；对于 Emoji 和图片，只有所有基础候选都无法显示时才把颜色作为回退色标。

图标选择器会载入当前列表，可添加、删除、排序、使用预设，并实时预览文件列表和节点内容。未知值或多字素值不能通过选择器保存。只有当前节点没有可用本地图标时才开始继承祖先。

## 限制

- 节点身份是当前规范化 Vault 路径，不是永久 ID。
- 不支持用 `README.md`、`index.md`、`_A.md` 等名称替代同名节点笔记。
- 合并遇到路径、frontmatter 冲突或相对链接安全拒绝时会停止，不提供复杂冲突合并界面或通用链接重写器；详见**合并节点之前**。
- Android 不提供 HTML5 拖拽把手或放置目标。
- 节点图标不会抓取远程图片、随意重着色 inline SVG、生成 PDF/视频缩略图、预览 HEIC/HEIF，也不提供内嵌视频/音频播放。
- 节点内容不是第二棵完整 Vault 目录树，也不提供普通文件的事务式多文件移动。
- 超大图谱会切换到 Canvas 渲染；层级结构保持完整，只限制可选的链接叠加。

## 隐私与安全

Folder Nodes 只在本地运行，不发起网络请求。只有在结构检查、迁移预览、链接索引和节点图谱等明确功能需要时，才读取 Vault 路径、元数据和笔记文字。

用户可以创建、修改、移动、重命名、合并或删除笔记和文件夹。多步操作会串行执行并核对已知冲突；批量维护会先预览、提交前复核。合并会检查受支持的相对链接，并拒绝不安全或无法判定的目标。**完整节点删除遵循 Obsidian 当前的文件删除设置**，不保证一定进入系统回收站。

插件只有在用户明确执行复制操作后才把生成的 Markdown 链接写入系统剪贴板，**从不读取剪贴板**。插件偏好和“不管理”规则保存在 `data.json`，节点的排序和隐藏设置保存在同名笔记中。

安全问题请按仓库的[安全策略](../../SECURITY.md)私下报告。

## 开发

使用 Node.js **24.19.0** 和 npm **11.17.0**。

```bash
npm ci
npm run check
npm run release:check
```

项目文档：

- [产品需求](../product-requirements.zh-CN.md)
- [交互规范](../ux-spec.zh-CN.md)
- [架构](../architecture.zh-CN.md)
- [测试策略](../testing-strategy.zh-CN.md)
- [变更记录](../../CHANGELOG.md)
- [贡献指南](../../CONTRIBUTING.md)

## 支持

- [Q&A](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/q-a)：使用和配置问题。
- [Ideas](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/ideas)：功能和工作流建议。
- [Show and tell](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/show-and-tell)：技巧和案例。
- [GitHub Issues](https://github.com/ZHYX91/obsidian-folder-nodes/issues/new/choose)：可复现 bug 和明确功能需求。

公开提交问题时，请提供 Folder Nodes 版本、Obsidian 版本、操作系统、合成目录结构和准确复现步骤，并删除真实 Vault 路径和笔记内容。

## 许可证

[MIT](../../LICENSE) © ZhengYX
