# 工程文件格式

> 状态：**已实现**（阶段 5）。当前容器版本 **v1.0**。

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
| `schemaVersion` | string | 容器版本号，当前为 `1.0`，迁移链依据      |
| `createdAt`     | string | 工程首次创建时间（ISO 8601）              |
| `modifiedAt`    | string | 最近一次保存时间（ISO 8601）              |

## 3. document（工程文档）

| 字段            | 类型   | 说明                               |
| --------------- | ------ | ---------------------------------- |
| `schemaVersion` | string | 文档版本号，当前为 `1.0`           |
| `projectId`     | string | 工程唯一 ID，创建后不再变化        |
| `name`          | string | 工程名称                           |
| `lengthUnit`    | string | 长度单位：`mm` / `cm` / `m` / `in` |
| `massUnit`      | string | 质量单位：`kg` / `g` / `t`         |
| `objects`       | array  | 模型对象列表                       |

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

- `kind`：`primitive` / `solid` / `mesh` / `sketch` / `feature`。
  阶段 5 只写入 `primitive`，其余类型为后续阶段预留。
- `primitiveType`：`box` / `sphere` / `cylinder` / `cone`。
- `parameters`：按 `primitiveType` 细分，字段与取值范围见
  `src/core/modeling/primitiveSpecs.ts`（长度单位 mm）。
- `transform.position` 单位与 `lengthUnit` 一致，`rotation` 单位为度。
- `materialId`：阶段 7 引入材料库前固定为 `null`。

## 4. 版本与迁移

`schemaVersion` 必须存在，迁移链以「源版本」为键逐级向上迁移：

| 源版本 | 目标版本 | 迁移规则                                                          |
| ------ | -------- | ----------------------------------------------------------------- |
| `0.9`  | `1.0`    | 扁平日历文档补上 `manifest` 包装层（阶段 5 之前设计稿约定的格式） |

约定：

- 版本号高于当前应用支持版本时**拒绝打开**并提示升级，不做静默降级。
- 迁移后版本号必须严格递增，缺少迁移规则时明确报错。
- 迁移只改变数据形状，不做业务校验；校验在迁移完成后统一执行。
- 校验失败时**不写入工程文档**，当前工程保持不变。

## 5. 校验规则

打开工程时逐项校验，任何一项不通过都会给出明确的中文错误：

| 校验项     | 规则                                                        |
| ---------- | ----------------------------------------------------------- |
| 根节点     | 必须是 JSON 对象                                            |
| manifest   | 必须存在，`schemaVersion` 与 `format` 为非空字符串          |
| document   | 必须存在                                                    |
| 文档字段   | `schemaVersion` / `projectId` / `name` 为非空字符串         |
| 单位       | `lengthUnit` / `massUnit` 必须在已知取值范围内              |
| 对象 ID    | 非空字符串且全工程唯一                                      |
| 对象类型   | `kind` 必须在已知取值范围内                                 |
| 几何参数   | 按类型细分，字段齐全、为有限数字且在允许范围内              |
| 变换       | 三个分量均为长度为 3 的有限数字数组，缩放绝对值 0.01 ~ 1000 |
| 显隐与材料 | `visible` 为布尔值，`materialId` 为字符串或 null            |

## 6. 写入约定

- **原子写入**：先写同目录下的临时文件，再改名替换。改名是原子操作，
  因此不会产生「写到一半的工程文件」；任何失败都会清理临时文件，
  **原文件保持完整**。
- **自动保存副本**：写入用户数据目录 `autosave/<projectId>.em3d`，
  与用户手动保存的文件路径完全分离，**自动保存不会覆盖手动保存的结果**。
- **最近工程列表**：写入用户数据目录 `recent-projects.json`，最多保留 10 条，
  按路径去重、按最近打开时间排序。

## 7. 读取约定

- 打开流程固定为：**JSON 解析 → 版本迁移 → 结构校验 → 写入工程文档**。
- 文件不存在、无读权限、是目录等情况返回明确的中文错误，而不是空文档。
- 界面层不直接读写文件，全部经由 `src/modules/project/projectService.ts`。
