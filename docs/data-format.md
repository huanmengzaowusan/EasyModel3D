# 工程文件格式

> 状态：**规划中**。工程文件读写在阶段 5 实现；本文件先固定数据结构约定，避免后续返工。

## 1. 文件容器

- 扩展名：`.em3d`。
- 初期采用单个 JSON 文件；如后续改用 ZIP 容器，内部结构保持下列约定。

```text
project.em3d
├── manifest.json      文件元信息与 schema 版本
├── document.json      工程文档与模型对象
├── geometry/          几何数据（阶段 8 引入）
├── materials/         材料快照（阶段 5 引入）
├── simulations/       分析设置（阶段 9 引入）
├── results/           求解结果（阶段 10 引入）
└── logs/              运行日志
```

## 2. document.json

```json
{
  "schemaVersion": "1.0",
  "projectId": "project-a1b2c3d4",
  "name": "DemoPart",
  "lengthUnit": "mm",
  "massUnit": "kg",
  "objects": [
    {
      "id": "body-1f2e3d4c",
      "name": "Block",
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
  ]
}
```

对应类型定义见 `src/core/types/document.ts`。

## 3. 约定

- 每个对象必须有稳定唯一 ID，创建后不再变化。
- `schemaVersion` 必须存在，用于后续版本迁移；遇到未来版本要给出明确提示而不是静默失败。
- 单位必须显式声明，禁止在模块之间默默混用 mm / m / MPa / Pa。
- 参数（parameters）与几何数据（geometry）分离存储。
- 保存必须先写临时文件再原子替换，保存失败不得破坏原文件。
