# PS-TextAlign — Photoshop 文本框二维对齐工具

## 1. 项目概述

- Project Name: PS-TextAlign
- Platform: Adobe Photoshop
- Language: ExtendScript (JavaScript / JSX)
- UI Framework: ScriptUI
- Project Type: Non-destructive Photoshop Text Alignment Tool

开发一个 Photoshop JSX 工具，实现段落文本框（Paragraph Text）内部的二维文字对齐功能，弥补 Photoshop 缺少原生文本框垂直对齐功能的问题。

目标是尽可能实现类似 Illustrator、InDesign、Figma 的文本框内部对齐体验，而不是普通的图层位置对齐。

## 2. 功能需求

### 2.1 水平对齐（Horizontal Alignment）

- Left：左对齐
- Center：水平居中
- Right：右对齐

### 2.2 垂直对齐（Vertical Alignment）

- Top：顶部对齐
- Center：垂直居中
- Bottom：底部对齐

### 2.3 二维组合对齐（Combined Alignment）

支持以下九种组合：

|        | Left | Center | Right |
| ------ | ---- | ------ | ----- |
| Top    | 左上 | 中上   | 右上  |
| Center | 左中 | 正中   | 右中  |
| Bottom | 左下 | 中下   | 右下  |

同时支持独立调整水平方向或垂直方向，未指定的对齐轴应保持原有状态。

### 2.4 批量处理

- 支持当前选中的单个文字图层。
- 支持多个选中文字图层。
- 每个文字图层应基于自身文本框独立计算对齐结果。
- 自动跳过非文字图层。
- 自动跳过不受支持的文字图层，并提供原因。
- 不因单个图层处理失败而中断整个批量操作。

## 3. 核心设计原则

以下为项目的强制性约束。

### 3.1 Geometry Preservation（几何属性保持）

对齐操作前后必须保持：

- 文本框位置不变。
- 文本框宽度不变。
- 文本框高度不变。
- 图层原始变换矩阵不变。
- 图层旋转角度不变。
- 图层缩放比例不变。

本项目的目标是调整文本框内部的文字，而不是移动整个文字图层。

### 3.2 Non-destructive（非破坏性）

必须保留：

- 文字内容。
- 文字可编辑性。
- 字体。
- 字号。
- 字体颜色。
- 字距。
- 行距。
- 段落间距。
- 混合字符样式。
- 混合段落样式中与本次对齐无关的属性。
- 原始字符之间的相对基线偏移。
- 图层样式。
- 其他与对齐无关的属性。

禁止：

- 栅格化文字。
- 将文字转换为形状。
- 插入空行。
- 插入空格。
- 插入不可见字符。
- 修改文字内容。
- 通过移动整个文字图层模拟内部对齐。
- 使用额外的永久性辅助图层实现对齐。

### 3.3 Idempotency（幂等性）

重复执行相同对齐操作时，结果必须保持一致。

例如，连续执行 100 次垂直居中，不应产生累积偏移。

切换不同对齐模式时，不得破坏原有字符之间的相对基线关系。

### 3.4 Axis Independence（对齐轴独立性）

单独执行水平对齐时：

- 不应主动修改垂直对齐设置。
- 如果水平对齐导致实际排版发生变化，应根据已有垂直对齐状态决定是否重新计算。
- 不应擅自覆盖未知的原始垂直布局。

单独执行垂直对齐时：

- 保留原始水平对齐方式。

执行组合对齐时：

- 优先执行水平对齐。
- 获取更新后的实际文字排版边界。
- 再执行垂直对齐。

## 4. 技术调研与可行性验证

不要直接假定某种 API 或技术方案可行。

首先调查 Photoshop ExtendScript DOM 和 Action Manager API，验证是否存在可直接控制段落文本框垂直对齐的属性，包括可能未公开或未暴露在 UI 中的属性。

重点研究：

- textKey
- textShape
- textStyleRange
- paragraphStyleRange
- bounds
- boundsNoEffects
- boundingBox
- transform
- baselineShift
- textItem.position
- textItem.width
- textItem.height
- textItem.justification

必须区分以下几种边界：

1. 段落文本框的几何边界。
2. 实际文字排版边界。
3. 可见字形的像素边界。
4. 图层特效产生的扩展边界。
5. 文档全局坐标系中的图层边界。
6. 文本框局部坐标系中的边界。

不得直接假定这些边界相等。

优先使用 Action Manager API 获取完整文字描述符，并尽可能通过最小范围的描述符修改实现功能。

### 4.1 水平对齐

优先使用 Photoshop 原生段落对齐属性。

可研究：

- textItem.justification
- paragraphStyleRange

必须验证混合段落样式是否会因 DOM 属性赋值而被意外覆盖。

如果 DOM 方式存在样式丢失风险，应通过 Action Manager 修改必要的段落对齐属性。

### 4.2 垂直对齐：方案 A — Baseline Shift

研究是否可以通过基线偏移实现文本框内部的整体垂直对齐。

基本思路：

- 获取文本框局部坐标系中的几何边界。
- 获取实际文字布局边界。
- 计算目标垂直偏移量。
- 对所有相关字符样式应用统一的相对基线偏移。

必须验证：

- baselineShift 是否影响行距。
- baselineShift 是否影响自动换行。
- baselineShift 是否改变首行基线计算。
- 多行文字能否整体移动。
- 是否存在文字裁切。
- 是否影响文本溢出判定。
- 是否可以正确处理混合字体和字号。
- 是否可以保留各字符原有的相对基线偏移。
- 如何准确处理 DPI、Point、Pixel 和变换矩阵。
- 如何避免累积偏移。
- 保存 PSD 并重新打开后是否仍然有效。

不得简单地将所有字符的 baselineShift 覆盖为相同数值。

### 4.3 垂直对齐：方案 B — Action Manager Descriptor

研究是否可以通过调整文字描述符中的内部排版属性，实现独立于文本框几何属性的垂直偏移。

包括但不限于：

- textShape
- textKey
- textStyleRange
- paragraphStyleRange
- 文本布局原点
- 内部排版偏移属性
- 未公开的文字对齐属性

允许研究内部描述符，但不能依赖尚未验证的字段或凭空假设 Photoshop 存在某个 API。

### 4.4 垂直对齐：方案 C — Alternative Solutions

如果上述方案均存在限制，可以研究其他非破坏性方案。

任何替代方案都必须符合第 3 节的核心设计原则。

如果 Photoshop 的文字排版引擎或 API 存在不可突破的限制，应明确说明限制及其原因。

不得通过降低验收标准或移动整个文字图层来伪装功能已经实现。

## 5. 坐标系统与精度

统一处理以下坐标系统：

- Document Space
- Layer Space
- Text Box Local Space
- Font Metrics Space

对于经过旋转或缩放的文字图层，应以文本框局部坐标系为依据进行对齐，而不是直接沿文档全局 X/Y 轴计算。

必须考虑：

- 文档 DPI。
- 像素与 Point 的转换。
- 非等比缩放。
- 旋转变换。
- 亚像素精度。
- 浮点数误差。
- 图层样式对可见边界的影响。

垂直居中默认优先考虑排版意义上的文字布局边界，使结果尽可能接近专业排版软件。

如果 Photoshop API 无法可靠获取布局边界，可以研究可见字形边界作为替代方案，但必须说明两者的视觉差异及适用范围。

不要使用针对特定字体或字号的硬编码补偿值。

支持场景下，目标几何对齐误差应不超过 1px。

## 6. UI 设计

使用 ScriptUI 创建轻量化操作界面。

整体风格应简洁、紧凑，尽可能接近 Photoshop 原生工具。

建议布局：

```
┌───────────────────────────┐
│       PS-TextAlign        │
├───────────────────────────┤
│ Horizontal Alignment      │
│     [ L ] [ C ] [ R ]     │
│                           │
│ Vertical Alignment        │
│     [ T ] [ C ] [ B ]     │
│                           │
│ Combined Alignment        │
│      ┌────┬────┬────┐      │
│      │ TL │ TC │ TR │      │
│      ├────┼────┼────┤      │
│      │ CL │ CC │ CR │      │
│      ├────┼────┼────┤      │
│      │ BL │ BC │ BR │      │
│      └────┴────┴────┘      │
│                           │
│         [ Close ]         │
└───────────────────────────┘
```

以上仅为布局示意，实际按钮应使用直观的文字对齐图标，而不是 TL、TC 等字母。

### UI 交互要求

- 点击按钮后立即执行对应对齐操作。
- 不需要额外点击 Apply。
- 独立水平、垂直对齐按钮。
- 九宫格组合对齐按钮。
- 自动识别当前选中的文字图层。
- 提供必要的 Tooltip。
- 无有效文字图层时给出提示。
- 批量处理时避免为每个图层弹出独立对话框。
- 处理完成后，如存在失败或跳过的图层，统一显示简洁报告。
- 支持 Photoshop 深色和浅色界面环境。
- 尽量避免频繁刷新造成闪烁。

不要将核心业务逻辑写在 ScriptUI 的事件回调内部。

如果 ScriptUI 在当前 Photoshop 环境中无法稳定提供常驻窗口，可以使用模态对话框或单次运行方式，不必为了常驻 UI 引入 CEP 或 UXP。

## 7. Core API 设计

核心功能必须与 UI 解耦，能够被其他 Photoshop JSX 工具直接调用。

建议使用命名空间：

```
PSTextAlign
```

建议提供以下公共接口：

```
PSTextAlign.alignHorizontal(layer, mode, options);

PSTextAlign.alignVertical(layer, mode, options);

PSTextAlign.align(layer, horizontal, vertical, options);

PSTextAlign.alignSelected(horizontal, vertical, options);

PSTextAlign.getTextBoxBounds(layer);

PSTextAlign.getTextContentBounds(layer);

PSTextAlign.validateLayer(layer);
```

水平模式：

```
"left"
"center"
"right"
null
```

垂直模式：

```
"top"
"center"
"bottom"
null
```

null 表示不主动修改对应方向的对齐方式。

调用示例：

```
// Horizontal alignment only
PSTextAlign.alignHorizontal(layer, "center");

// Vertical alignment only
PSTextAlign.alignVertical(layer, "center");

// Combined alignment
PSTextAlign.align(layer, "center", "center");

// Batch alignment
PSTextAlign.alignSelected("left", "bottom");
```

核心 API 不应直接弹出 alert。

建议返回结构化结果：

```
{
    success: true,
    layerId: 123,
    changed: true,
    horizontal: "center",
    vertical: "center",
    warnings: [],
    error: null
}
```

实际接口可以根据技术调研结果适当调整，但应保留清晰的模块边界。

## 8. 项目结构

如果当前目录为空，建议采用以下结构：

```
PS-TextAlign/
├── src/
│   ├── core/
│   │   ├── ActionManager.jsxinc
│   │   ├── TextDescriptor.jsxinc
│   │   ├── TextGeometry.jsxinc
│   │   ├── TextAlignment.jsxinc
│   │   └── LayerUtils.jsxinc
│   ├── ui/
│   │   └── AlignmentUI.jsxinc
│   └── PS-TextAlign.jsx
├── tests/
│   ├── diagnostics/
│   ├── fixtures/
│   └── TEST_REPORT.md
├── docs/
│   ├── TECHNICAL_DESIGN.md
│   ├── API.md
│   └── LIMITATIONS.md
├── dist/
│   └── PS-TextAlign.jsx
├── CHANGELOG.md
└── README.md
```

开发阶段采用模块化结构，最终提供可独立运行的单文件 JSX 发布版本，方便安装、分发及集成到现有 Photoshop Pipeline。

如果当前目录已经存在项目代码，应首先分析现有目录结构、代码规范及公共模块，再决定如何集成。

不要擅自重构无关代码，也不要为了符合建议目录结构而过度设计。

## 9. 兼容性要求

### 必须支持

- 横排段落文本（Horizontal Paragraph Text）。
- 单行文字。
- 多行文字。
- 英文。
- 中文。
- 日文。
- 混合语言。
- 自动换行。
- 手动换行。
- 混合字体及字号。
- 自定义字距及行距。
- 不同文档分辨率。
- 单图层及多图层操作。

### 尽可能支持

- 旋转后的文字图层。
- 等比及非等比缩放后的文字图层。
- 不同字符基线偏移。
- 混合段落样式。
- 带描边、投影等图层样式的文字图层。
- 文档边缘附近的文本框。
- 不同 Photoshop 版本。

### 暂不要求支持

- 点文本（Point Text）。
- 路径文字（Text on Path）。
- 竖排文字（Vertical Text）。
- 变形文字（Warped Text）。
- 智能对象内部的文字图层。
- 实时自动重新对齐。
- CEP / UXP 插件开发。

对于暂不支持或无法正确处理的情况，必须检测并明确提示，不允许产生错误的静默修改。

## 10. 数据安全与异常处理

每次操作应遵守以下原则：

- 修改前保存必要的原始文字描述符。
- 操作失败时恢复原始状态。
- 检测文字溢出及裁切风险。
- 对空文本和无有效可见文字的情况进行处理。
- 不改变图层锁定状态。
- 不改变图层可见性。
- 保留原有选中图层。
- 保留当前活动图层。
- 操作结束后恢复 Photoshop 原有单位设置及其他首选项。
- 不创建残留的辅助图层。
- 不产生无关的文档修改。

每次按钮点击所触发的全部图层操作，应合并为一个 History State，支持一次 Undo 完整撤销。

没有实际变化时，尽量避免产生多余的 History State。

## 11. 对齐状态与持久化

研究是否需要记录工具应用的垂直对齐状态及基线补偿值。

如果需要持久化状态，应考虑：

- PSD 保存后重新打开。
- 图层复制。
- 图层 ID 变化。
- 用户手动修改文字。
- 用户手动调整基线。
- 用户修改文本框尺寸。
- 用户修改字体及字号。
- 用户通过其他工具修改文字描述符。

不能假定上一次记录的文字布局数据仍然有效。

优先采用无需额外状态或能够从当前文字描述符可靠重建状态的方案。

如果必须使用元数据，应确保元数据不会破坏原始文档、不会覆盖其他工具的数据，并说明实现方式。

不得将未经验证的实时对齐能力作为已经实现的功能。

## 12. 性能与代码质量

- 使用 ExtendScript 兼容的 JavaScript 语法。
- 不依赖 Node.js。
- 不依赖现代浏览器 API。
- 不引入不必要的第三方库。
- 避免过度封装。
- 避免频繁调用 Action Manager。
- 尽量减少重复读取文字描述符。
- 避免无意义的文档刷新。
- 避免不必要的临时图层及临时文档。
- 使用清晰、统一的英文命名。
- 提供必要的英文代码注释。
- 提供可开关的 Debug 日志。
- 所有临时资源必须可靠清理。
- 不使用未经验证的 Photoshop API。

在保证正确性和非破坏性的前提下优化性能。

## 13. 测试与验收

至少覆盖以下测试场景：

| ID   | Test Case                    |
| ---- | ---------------------------- |
| T01  | 单行英文                     |
| T02  | 多行中文                     |
| T03  | 多行日文                     |
| T04  | 中英文日文混合               |
| T05  | 自动换行                     |
| T06  | 手动换行                     |
| T07  | 混合字体及字号               |
| T08  | 自定义行距及字距             |
| T09  | 混合字符基线偏移             |
| T10  | 不同文档 DPI                 |
| T11  | 九种组合对齐                 |
| T12  | 独立水平对齐                 |
| T13  | 独立垂直对齐                 |
| T14  | 连续执行 100 次相同对齐      |
| T15  | Top → Center → Bottom → Top  |
| T16  | 修改文字内容后重新对齐       |
| T17  | 修改文本框尺寸后重新对齐     |
| T18  | 文字超出文本框高度           |
| T19  | 多个文字图层批量对齐         |
| T20  | 旋转后的文字图层             |
| T21  | 缩放后的文字图层             |
| T22  | 带描边及投影的文字图层       |
| T23  | PSD 保存并重新打开           |
| T24  | Undo / Redo                  |
| T25  | 非文字图层及不支持的文字类型 |
| T26  | 空文本及特殊字符             |

### 验收指标

- 文本框位置不变。
- 文本框尺寸不变。
- 原始图层变换矩阵不变。
- 原始文字内容不变。
- 与本次对齐无关的字符及段落样式完整保留。
- 无累积偏移。
- 无意外文字裁切。
- 无残留辅助图层。
- 无未处理异常。
- 单次操作可完整撤销。
- 支持场景下对齐误差不超过 1px。

建议通过 Action Manager 记录修改前后的完整文字描述符，并进行字段级差异比较，验证是否存在不应发生的属性修改。

测试报告必须区分：

- PASS：已经实际运行并验证。
- FAIL：实际运行后失败。
- SKIP：当前环境不支持或无法运行。
- NOT TESTED：尚未验证。

禁止将理论推断、静态代码检查或语法检查标记为 Photoshop 实机测试通过。

## 14. 开发执行顺序

### Phase 1 — Research

调查 Photoshop API 和文字排版机制，确认候选技术路线及其限制。

### Phase 2 — Proof of Concept

开发最小化诊断脚本和 PoC。

优先验证：

1. 文本框几何属性能否保持不变。
2. 多行文字能否可靠实现内部垂直居中。
3. 字符及段落样式能否完整保留。
4. 对齐操作是否满足幂等性。
5. 是否存在不可接受的文字裁切或排版变化。

在核心方案尚未验证之前，不要投入大量时间开发 UI。

### Phase 3 — Core Implementation

实现文字描述符处理、边界计算、坐标转换、二维对齐、异常恢复及批量处理模块。

### Phase 4 — UI Implementation

实现 ScriptUI 界面、独立对齐按钮、九宫格组合对齐按钮及操作报告。

### Phase 5 — Verification

执行测试，修复问题，记录已知限制。

### Phase 6 — Distribution

生成独立可运行的 JSX 发布文件，完善安装及使用文档。

## 15. 最终交付内容

- 完整项目源代码。
- 可直接运行的 PS-TextAlign.jsx。
- Photoshop API 诊断脚本。
- 技术设计文档。
- 公共 API 文档。
- 安装及使用说明。
- 测试报告。
- 已知问题及限制说明。
- 后续扩展建议。

## 16. 开发指令

请首先检查当前工作目录及可用的开发环境，然后按照上述需求开展开发。

如果当前环境无法直接启动 Photoshop：

- 先完成 API 调研。
- 编写可在 Photoshop 中执行的诊断 JSX。
- 提供最小化可行性验证脚本。
- 输出足够详细的诊断日志。
- 明确标注需要人工运行验证的项目。
- 不得虚构实机运行结果。

允许根据实际调研结果优化技术路线，但不得擅自放宽核心设计原则。

遇到 Photoshop API 的根本性限制时，优先提供准确的技术结论，而不是强行实现不可靠的功能。

除非遇到必须由用户决定的关键技术取舍，否则不需要频繁询问用户，直接推进开发。

项目质量优先于功能数量，正确性优先于开发速度。



# 补充需求：Reusable Core Library & Headless Execution

本项目不仅是一个独立的 Photoshop UI 工具，同时也是一个可被其他 ExtendScript 项目复用的功能库。

请将以下要求作为强制性架构约束。

## Core Library

- 核心模块必须完全独立于 ScriptUI。
- 核心模块不得引用任何 UI 对象。
- 核心模块加载时不得自动执行任何文档操作。
- 核心模块加载时不得创建窗口或弹出对话框。
- 不得依赖用户交互。
- 所有目标文档、图层和操作参数应尽可能显式传入。
- 不得强制依赖当前活动图层或选中图层。
- 如果 Action Manager 必须切换活动图层，应在操作结束后恢复原始状态。
- 使用独立的 PSTextAlign 命名空间，避免污染全局作用域。
- 支持通过 #include 或 $.evalFile 加载。
- 重复加载时应避免命名空间冲突及意外状态重置。

## Headless Execution

所有公共 API 必须支持无界面调用，包括：

- 水平对齐。
- 垂直对齐。
- 二维组合对齐。
- 指定图层批量对齐。
- 选中图层批量对齐。
- 文本框几何信息查询。
- 文字布局边界查询。
- 图层兼容性检测。

这里的 Headless 指在 Photoshop 宿主环境中无 ScriptUI、无弹窗、无人工交互地执行，不代表脱离 Photoshop 进程运行。

## Error Handling

- 核心模块不得调用 alert、confirm 或 prompt。
- 使用结构化返回值报告执行结果、警告及错误。
- Debug 日志应支持关闭或通过回调函数交由宿主脚本处理。
- 支持调用方控制异常处理策略。

## History Management

支持由调用方控制 History State 管理。

当作为独立工具运行时，将一次完整对齐操作合并为一个 History State。

当作为其他脚本的子模块调用时，允许调用方自行管理 History State，避免嵌套 suspendHistory 或产生额外的撤销记录。

## Distribution

最终至少提供两个独立发布文件：

- dist/PSTextAlign.core.jsxinc：完整、自包含的核心功能库，不包含任何 UI。
- dist/PS-TextAlign.jsx：包含核心功能库与 ScriptUI 的独立工具。

两个发布版本必须共享同一套核心实现，不允许分别维护两套对齐算法。

提供完整 API 文档及无界面调用示例。

最终验收时，必须通过一个不包含任何 ScriptUI 代码的第三方 JSX 测试脚本调用核心功能库，以验证其独立性及可复用性。



## Git 约定

- 请新建一个仓库，远程：`origin` = `git@github.com:vibe-penguin/PS-TextAlign.git`（SSH），主分支 `main`。
- 提交身份：`vibe-penguin` / `codyrshaw@outlook.com`（已在本仓库 `.git/config` 中设置；全局 `~/.gitconfig` 是另一个账号，不要改动）。
- SSH 认证：仓库 `.git/config` 的 `core.sshcommand` 已指定 `~/.ssh/id_ed25519_personal` 密钥。不要用 `GIT_SSH_COMMAND` 环境变量覆盖它，否则会回退到默认密钥并以另一个 GitHub 账号（`shourongqiang-cmyk`）认证，push 会因无权限被拒。可用 `git push --dry-run origin main` 无副作用地验证推送通道。
- 当前开发机已安装 Node.js（`C:\Program Files\nodejs\node.exe`，v26.14.0），`tests/test_json_compat.js` 已验证通过。若 Claude Code 会话的 PATH 尚未刷新导致找不到 `node`，可用完整路径运行：`"/c/Program Files/nodejs/node.exe" tests/test_json_compat.js`。本机没有 `gh`（不在 PATH 中），GitHub 操作直接使用 git。
- 仅在用户明确要求时才 commit / push；push 前先运行上述两套测试并查看 `git status`。
- 提交信息沿用现有风格：英文、祈使句、简短（如 `Retry only invalid translation layers`）。
- 仓库在 Windows 上，Git 会提示 LF/CRLF 转换警告，属正常现象，不要为此批量改换行符。