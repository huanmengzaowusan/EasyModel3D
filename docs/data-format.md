# 工程文件格式

> 状态：**已实现**（阶段 5 持久化、阶段 7 材料快照、阶段 8 草图 / 特征 / 实体、
> 阶段 9 网格与工况、1.1.0 多工况与结果持久化）。
> 当前容器版本 **v1.3**。

## 1. 文件容器

- 扩展名：`.em3d`
- 单个 JSON 文件，UTF-8 编码，2 空格缩进（便于人工查看与版本差异对比）
- 顶层结构为「元信息 + 文档」两层：

```json
{
  "manifest": { "...": "文件元信息" },
  "document": { "...": "工程文档" }
}
```

> 早期设计稿中的 ZIP 容器方案仍然可用：把本文件放进 ZIP 的 `document.json` 位置即可，
> 内部结构约定不变。

## 2. manifest（元信息）

| 字段            | 类型   | 说明                                      |
| --------------- | ------ | ----------------------------------------- |
| `format`        | string | 固定为 `em3d`，用于识别非本程序产生的文件 |
| `application`   | string | 写入程序名，当前为 `EasyModel 3D`         |
| `schemaVersion` | string | 容器版本号，当前为 `1.3`，迁移链依据      |
| `createdAt`     | string | 工程首次创建时间（ISO 8601）              |
| `modifiedAt`    | string | 最近一次保存时间（ISO 8601）              |

## 3. document（工程文档）

| 字段            | 类型   | 说明                                            |
| --------------- | ------ | ----------------------------------------------- |
| `schemaVersion` | string | 文档版本号，当前为 `1.3`                        |
| `projectId`     | string | 工程唯一 ID，创建后不再变化                     |
| `name`          | string | 工程名称                                        |
| `lengthUnit`    | string | 长度单位：`mm` / `cm` / `m` / `in`              |
| `massUnit`      | string | 质量单位：`kg` / `g` / `t`                      |
| `objects`       | array  | 模型对象列表                                    |
| `materials`     | array  | 材料快照（阶段 7 起，可选）                     |
| `simulation`    | object | 仿真状态：多工况 + 持久化结果（1.1.0 起，可选） |

模型对象：

```json
{
  "id": "body-1f2e3d4c",
  "name": "长方体 1",
  "kind": "primitive",
  "primitiveType": "box",
  "parameters": { "width": 100, "height": 50, "depth": 30 },
  "transform": {
    "position": [0, 0, 0],
    "rotation": [0, 0, 0],
    "scale": [1, 1, 1]
  },
  "materialId": null,
  "visible": true
}
```

- `kind`：`primitive` / `sketch` / `feature` / `solid` / `mesh`。
  `primitive` 为阶段 3 基础几何体；`sketch` / `feature` / `solid` 为阶段 8 引入
  （载荷见 3.1）；`mesh` 为阶段 9 有限元网格对象（见 3.2）。
- `primitiveType`：`box` / `sphere` / `cylinder` / `cone`。
- `parameters`：按 `primitiveType` 细分，字段与取值范围见
  `src/core/modeling/primitiveSpecs.ts`（长度单位 mm）；
  `sketch` / `solid` 对象的 `parameters` 当前为空对象，保留统一参数读写通道。
- `transform.position` 单位与 `lengthUnit` 一致，`rotation` 单位为度。
- `materialId`：阶段 7 起指向材料库中的材料 ID（`null` 表示未指定材料）。
  分配关系保存在文档里，材料参数本身保存在 `materials` 快照中。

### 3.1 草图 / 特征 / 实体对象（阶段 8 起）

草图对象（`kind: 'sketch'`，二维几何 + 约束，坐标以草图平面为 XY、单位 mm）：

```json
{
  "id": "sketch-1a2b3c4d",
  "name": "草图 1",
  "kind": "sketch",
  "sketch": {
    "plane": "xy",
    "entities": [
      {
        "id": "rectangle-9f8e7d6c",
        "kind": "rectangle",
        "corner": { "x": 0, "y": 0 },
        "width": 20,
        "height": 12
      }
    ],
    "constraints": [
      {
        "id": "constraint-5a5a5a5a",
        "kind": "distance",
        "entities": [],
        "points": ["rectangle-9f8e7d6c.corner"],
        "value": 5
      }
    ]
  },
  "parameters": {}
}
```

- `plane`：`xy` / `xz` / `yz`。
- 实体 `kind`：`line`（start/end 点）、`circle`（center + radius）、
  `rectangle`（corner 角点 + width/height）。
- 约束 `kind`：`coincident` / `horizontal` / `vertical` / `parallel` /
  `perpendicular` / `equal` / `distance` / `radius` / `diameter` / `angle` /
  `fix` / `pointOnEntity`；`points` 为 `实体ID.端点` 引用（如 `line-1.start`），
  `value` 为距离（mm）/ 半径（mm）/ 角度（°）；可选 `reference`（参考尺寸，
  不参与求解）与 `disabled`（保留但不求解）。

特征对象（`kind: 'feature'`，由草图生成精确 B-rep 实体）：

```json
{
  "id": "feature-2b2b2b2b",
  "name": "拉伸体 1",
  "kind": "feature",
  "feature": { "type": "extrude", "sketchId": "sketch-1a2b3c4d" },
  "parameters": { "distance": 20 }
}
```

- `feature.type`：`extrude`（参数 `distance`，0.01 ~ 1000000 mm）或
  `revolve`（参数 `angle`，0.01 ~ 360°，可选 `axis: { point, direction }`）。
- `feature.sketchId` 指向草图对象；草图变化后特征自动重新求值。

实体对象（`kind: 'solid'`，布尔运算结果或 STEP 导入）：

```json
{
  "id": "solid-3c3c3c3c",
  "name": "并集 1",
  "kind": "solid",
  "solid": {
    "type": "boolean",
    "operation": "union",
    "firstObjectId": "feature-2b2b2b2b",
    "secondObjectId": "solid-4d4d4d4d"
  },
  "parameters": {}
}
```

- `solid.type: 'boolean'`：`operation` 为 `union` / `difference` / `intersection`，
  引用两个已有对象（来源变化后自动重新求值）。
- `solid.type: 'imported'`：`step` 为完整 STEP 文本、`fileName` 为来源文件名、
  可选 `solidIndex` 区分多实体文件中的第 N 个实体。STEP 文本随工程保存，
  重新打开无需源文件。
- 已知限制：多实体 STEP 导入时每个对象复制完整 STEP 文本，工程文件体积会相应增大；
  待后续阶段改为共享存储。

### 3.2 网格与分析工况（阶段 9 ~ 10）

网格对象 `kind: 'mesh'` 保存由 Gmsh 生成的线性四面体网格：

```json
{
  "id": "mesh-1a2b3c4d",
  "name": "网格 1",
  "kind": "mesh",
  "mesh": {
    "sourceObjectId": "body-1f2e3d4c",
    "sourceSignature": "primitive:box:...",
    "settings": { "elementSize": 5 },
    "nodes": [0, 0, 0, 10, 0, 0],
    "nodeCount": 2,
    "tets": [0, 1, 2, 3],
    "tetCount": 1,
    "surfaceTriangles": [0, 1, 2],
    "surfaceTriangleCount": 1,
    "surfaceGroups": [{ "entityTag": 1, "triangleIndices": [0] }],
    "quality": {
      "tetCount": 1,
      "nodeCount": 2,
      "minVolume": 0,
      "maxVolume": 0,
      "negativeVolumeCount": 0,
      "minAspectRatio": 0,
      "maxAspectRatio": 0,
      "meanAspectRatio": 0,
      "meshVolume": 0
    },
    "generator": "Gmsh 4.13.1"
  },
  "parameters": { "elementSize": 5 }
}
```

- 坐标单位 mm；节点坐标与四面体索引均为扁平数组，保证 JSON 往返无损。
- `sourceSignature` 与源对象当前签名不一致时网格被判定为过期，禁止求解。
- `surfaceGroups` 按 Gmsh 几何面实体 tag 分组，是边界条件与载荷的施加目标。

### 3.3 仿真状态：多工况与持久化结果（1.1.0 起）

工程级仿真状态 `document.simulation`（1.2 及更早版本的单工况由迁移链包装）：

```json
{
  "activeCaseId": "case-1",
  "cases": [{ "...": "分析工况，结构见下" }],
  "results": [{ "...": "持久化求解结果，结构见下" }]
}
```

分析工况（`SimulationCase`）：

```json
{
  "id": "case-1",
  "name": "悬臂梁粗网格",
  "description": "单元尺寸 5mm",
  "meshObjectId": "mesh-1a2b3c4d",
  "boundaryConditions": [{ "id": "fix-1", "kind": "fixed-support", "faceGroupEntityTags": [1] }],
  "loads": [
    { "id": "load-1", "kind": "force", "faceGroupEntityTags": [2], "components": [0, -1000, 0] },
    { "id": "load-2", "kind": "pressure", "faceGroupEntityTags": [3], "value": 1 }
  ],
  "solverSettings": { "timeoutMs": 300000 },
  "createdAt": "2026-12-20T00:00:00.000Z",
  "modifiedAt": "2026-12-20T08:00:00.000Z"
}
```

- 力单位 N，压力单位 MPa（= N/mm²）；未知 BC/载荷类型必须报错，不允许静默忽略。
- `description` 与 `solverSettings` 可选；`createdAt` / `modifiedAt` 必填。
- `activeCaseId` 失效（指向不存在的工况）时**警告**，运行时回退到第一个工况。

持久化求解结果（`PersistedSimulationResult`）：

```json
{
  "resultId": "result-1a2b3c4d",
  "caseId": "case-1",
  "meshObjectId": "mesh-1a2b3c4d",
  "meshSourceSignature": "primitive:box:...",
  "sourceObjectSignature": "primitive:box:...",
  "inputSignature": "a1b2c3d4",
  "solverVersion": "2.22",
  "solvedAt": "2026-12-20T08:00:00.000Z",
  "nodeCount": 192,
  "tetCount": 536,
  "displacement": [0, 0, 0, 0.01, 0, 0],
  "displacementMagnitude": [0, 0.01],
  "vonMises": [0, 12.5],
  "maxDisplacement": { "nodeIndex": 1, "value": 0.01 },
  "maxVonMises": { "nodeIndex": 1, "value": 12.5 },
  "minVonMises": { "nodeIndex": 0, "value": 0 },
  "warnings": [],
  "units": { "length": "mm", "stress": "MPa", "force": "N" }
}
```

- **绑定关系**：每条结果必须绑定 `caseId`（所属工况）与 `meshObjectId` + 网格签名
  （求解时网格），不允许只靠数组下标对应。
- **有效性判定使用签名而不是时间戳**（`evaluateResultStatus`）：
  - `corrupt`：结果数据本身损坏（数组长度与节点数不一致、包含 NaN/Infinity）；
  - `missing`：引用的工况或网格对象已不存在；
  - `stale`：网格重新生成（节点/单元数或 `meshSourceSignature` 变化）、
    源几何修改（`sourceObjectSignature` 变化）、或工况输入变化
    （`inputSignature` 覆盖约束、载荷与求解设置的内容）；
  - `valid`：其余情况。视口相机、主题等显示状态不参与判定。
- **结果保留策略**：同一工况可保留多次求解记录（历史可追溯，新结果追加不覆盖）；
  **删除工况时其全部结果一并删除**（固定策略，结果离开工况无法判定有效性）。
- **结果存储策略（ADR-0014）**：结果内嵌 `.em3d`（方案 A），与现有网格内嵌约定、
  原子写入一致；实测教学规模结果（约 200 节点 ~ 数千节点）JSON 增量在数百 KB 量级，
  不需要独立的资源文件方案。工程文件读取体积上限 256MB 保护不变。
- 阶段 10 的 `.inp`、`.frd`、求解日志默认不写入工程文件；输入文本与日志通过求解结果
  返回，`keepFiles` 调试开关可保留临时工作目录以便复现。

## 4. materials（材料快照，阶段 7 起）

工程内实际使用到的材料会随工程一起保存，使工程自包含、结果可复现：
即使本机材料库后续变化，重新打开工程仍然得到保存当时使用的材料参数。

```json
"materials": [
  {
    "id": "steel-q235",
    "name": "碳素结构钢",
    "grade": "Q235",
    "category": "metal",
    "properties": {
      "density": 7.85,
      "elasticModulus": 210000,
      "poissonRatio": 0.3,
      "yieldStrength": 235
    },
    "source": "GB/T 700-2006《碳素结构钢》",
    "scope": "厚度 ≤ 16 mm 的热轧钢板、型钢；教学用典型值，不适用于冲击、疲劳或焊接热影响区工况。",
    "notes": "密度取 7.85 g/cm³，弹性模量取 210 GPa，泊松比取 0.30。"
  }
]
```

约定：

- **可选字段**：没有指定材料的工程不写入该段，旧版本工程文件不受影响。
- **只收录被引用的材料**：未使用的材料不会写入工程文件。
- **物性单位固定**：密度 g/cm³、弹性模量与屈服强度 MPa、泊松比无量纲、
  导热系数 W/(m·K)；单位随数值一起写入文件，不依赖外部约定。
- **来源与适用范围必填**：快照中缺少 `source` 或 `scope` 的材料会被拒绝。
- **解析优先级**：工程快照 > 内置材料库（`materials/materials.json`）。
- **引入时未单独升版本**：该可选字段在阶段 7 加入；随后阶段 9 因网格与工况
  升级到容器版本 `1.2`，旧文件由迁移链自动升级。

## 5. 版本与迁移

`schemaVersion` 必须存在，迁移链以「源版本」为键逐级向上迁移：

| 源版本 | 目标版本 | 迁移规则                                                                     |
| ------ | -------- | ---------------------------------------------------------------------------- |
| `0.9`  | `1.0`    | 扁平日历文档补上 `manifest` 包装层（阶段 5 之前设计稿约定的格式）            |
| `1.0`  | `1.1`    | 无字段改写（对象载荷为新增可选内容）；容器版本随阶段 8 统一升到 1.1          |
| `1.1`  | `1.2`    | 无字段改写（网格数据与单工况为新增可选内容）；容器版本随阶段 9 升到 1.2      |
| `1.2`  | `1.3`    | 单工况 `simulation` 包装为多工况容器（`cases: [旧工况]` + 空结果列表），     |
|        |          | 旧工况缺失的 `createdAt` / `modifiedAt` 补充迁移时刻；无工况的文件保持无仿真 |

约定：

- 版本号高于当前应用支持版本时**拒绝打开**并提示升级，不做静默降级。
- 迁移后版本号必须严格递增，缺少迁移规则时明确报错。
- 迁移只改变数据形状，不做业务校验；校验在迁移完成后统一执行。
- 校验失败时**不写入工程文档**，当前工程保持不变。

## 6. 校验规则

打开工程时逐项校验，任何一项不通过都会给出明确的中文错误：

| 校验项                                                                             | 规则                                                                   |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 根节点                                                                             | 必须是 JSON 对象                                                       |
| manifest                                                                           | 必须存在，`schemaVersion` 与 `format` 为非空字符串                     |
| document                                                                           | 必须存在                                                               |
| 文档字段                                                                           | `schemaVersion` / `projectId` / `name` 为非空字符串                    |
| 单位                                                                               | `lengthUnit` / `massUnit` 必须在已知取值范围内                         |
| 对象 ID                                                                            | 非空字符串且全工程唯一                                                 |
| 对象类型                                                                           | `kind` 必须在已知取值范围内                                            |
| 几何参数                                                                           | 按类型细分，字段齐全、为有限数字且在允许范围内                         |
| 变换                                                                               | 三个分量均为长度为 3 的有限数字数组，缩放绝对值 0.01 ~ 1000            |
| 显隐与材料                                                                         | `visible` 为布尔值，`materialId` 为字符串或 null                       |
| 草图载荷                                                                           | `sketch.plane` 为 `xy` / `xz` / `yz`；实体 `kind` 为                   |
| `line` / `circle` / `rectangle` 且字段齐全有限；`constraints` 为数组；             |
| 约束 `kind` 已知、`points` 为合法点引用、`value` 为有限数字                        |
| 特征载荷                                                                           | `feature.type` 为 `extrude` / `revolve`；`sketchId` 非空字符串；       |
| `axis` 存在时 point/direction 为长度 3 的有限数字数组且方向非零向量；              |
| 参数（distance / angle）为有限数字且在规格范围内                                   |
| 实体载荷                                                                           | `solid.type` 为 `boolean` / `imported`；boolean 时 `operation` 已知且  |
| 两个来源 ID 非空；imported 时 `step` / `fileName` 非空、`solidIndex` 为非负整数    |
| 依赖引用                                                                           | 特征引用的草图不存在、布尔来源对象不存在时给出**警告**（不阻断打开，   |
| 对象以最后求值结果显示）                                                           |
| 材料快照                                                                           | `materials` 若存在必须为数组，每条都是合法材料且 ID 不重复             |
| 材料引用                                                                           | 对象引用的材料在快照与内置材料库中都不存在时给出**警告**（不阻断打开） |
| 网格载荷                                                                           | `mesh` 存在时 `sourceObjectId` / `sourceSignature` 非空，              |
| `nodes` / `tets` / `surfaceTriangles` 为数字数组且计数一致，`quality` 字段齐全有限 |
| 分析工况                                                                           | `simulation` 存在时 `cases` / `results` 为数组；每条工况字段齐全合法， |
| 未知类型与空面组直接拒绝；工况 ID 重复报错；引用缺失网格给出**警告**               |
| 持久化结果                                                                         | `resultId` / `caseId` / `meshObjectId` 等追溯字段为非空字符串，        |
| `displacement` / `displacementMagnitude` / `vonMises` 长度与节点数一致且全部有限； |
| 极值条目在节点范围内；`units` 必须声明 mm / MPa / N；结果 ID 重复给出**警告**；    |
| 结果引用缺失工况给出**警告**；**损坏结果只警告并隔离，不阻断工程打开**             |

## 7. 写入约定

- **原子写入**：先写同目录下的临时文件，再改名替换。改名是原子操作，
  因此不会产生「写到一半的工程文件」；任何失败都会清理临时文件，
  **原文件保持完整**。
- **自动保存副本**：写入用户数据目录 `autosave/<projectId>.em3d`，
  与用户手动保存的文件路径完全分离，**自动保存不会覆盖手动保存的结果**。
- **最近工程列表**：写入用户数据目录 `recent-projects.json`，最多保留 10 条，
  按路径去重、按最近打开时间排序。

## 8. 编辑历史与工程文件的关系

- **历史不写入工程文件**：撤销 / 重做属于会话级状态，
  序列化它会让文件体积随操作次数膨胀，且打开他人工程时
  历史引用的对象 ID 在当前工程中未必存在。
- **新建 / 打开 / 恢复自动保存时清空历史**：这些场景换掉了整个文档，
  旧的历史步骤已失去意义。
- **保存工程时保留历史**：文档内容没有改变，撤销能力仍然成立。
- 撤销 / 重做后工程会被标记为存在未保存修改（保守策略，避免漏保存）。

## 9. 读取约定

- 打开流程固定为：**JSON 解析 → 版本迁移 → 结构校验 → 写入工程文档**。
- 文件不存在、无读权限、是目录等情况返回明确的中文错误，而不是空文档。
- 界面层不直接读写文件，全部经由 `src/modules/project/projectService.ts`。

## 求解结果（1.1.0 起，随工程持久化）

1.1.0 起 `PersistedSimulationResult` 随工程保存（结构见 3.3）：

- 求解成功后结果与工况 ID、网格签名、工况输入签名绑定，追加到 `simulation.results`；
- 保存工程时结果随 `.em3d` 一起原子写入；重新打开工程后结果面板与云图自动恢复
  （仅 `valid` 结果显示云图）；
- 结果过期（stale）或损坏（corrupt）时：云图自动清除、CSV / 报告导出被明确拒绝
  并说明原因，但工程主体不受影响；
- CSV 与 Markdown 报告是普通文本文件，不属于工程文件的一部分：
  节点号与 CalculiX 一致使用 1 基编号，坐标与数值单位在表头明确标注（mm / MPa）。

1.0.x 时代「结果仅保存在会话内存」的边界说明已由本节取代；「结果离开工况无法判定
有效性，因此删除工况时同时删除其结果」的策略见 3.3。
