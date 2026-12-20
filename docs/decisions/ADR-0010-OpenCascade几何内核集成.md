# ADR-0010：采用 OpenCascade.js 作为参数化 CAD 几何内核，并经 GeometryKernelAdapter 隔离

- 状态：已采纳
- 日期：阶段 8（2026-12-20）

## 背景

阶段 8 要求从 Three.js 参数化网格升级为真实参数化 CAD：精确 B-rep 实体、布尔并/差/交、
精确体积与表面积、STEP 导入导出。设计文档明确：

- Three.js 只是显示引擎，不得承担几何内核职责（ADR-0003）；
- OpenCascade.js 的具体包、版本、构建方式和 API 必须在实施时核实，不得凭空编造接口；
- 内核失败必须返回可识别错误，不得静默。

实施前实测核实的结论（以 `tests/unit/occtKernel.test.ts` 真实 wasm 集成测试为准）：

- npm 包 `opencascade.js@1.1.1` 可用，内核版本 OpenCascade 7.4.0，许可证 LGPL-2.1-only；
- wasm 体积约 65 MB，随渲染端产物分发（Vite 固定产物名 `assets/opencascade.wasm`）；
- embind 多态构造器按重载拆成 `_1`、`_2`、`_3` 等独立类，绑定名与实参个数不可臆测；
- `BRepBuilderAPI_MakePolygon` 必须用「默认构造 + `Add_1` 逐点加入 + `Close`」；
  四点构造器 `MakePolygon_3` 实测会得到错误拓扑；
- 该 wasm 构建对超过约 8 个字符的文件名会错误解释字符串，STEP 交换必须用固定短文件名；
- wasm 以二进制形式加载（`Module.wasmBinary`），浏览器渲染进程无法直接读 Node 路径。

## 决策

1. **内核选型**：采用 `opencascade.js@1.1.1`（OpenCascade 7.4.0，LGPL-2.1-only），
   作为阶段 8 的唯一几何内核实现。
2. **隔离边界**：所有内核调用只暴露给 `src/engines/kernel/GeometryKernelAdapter`，
   `occt/occtAdapter.ts` 是唯一直接接触 OpenCascade 绑定的文件；
   界面组件与应用服务（cadService/kernelService/shapeService）不得引用内核实现
   （落实 ADR-0003「UI 组件不得直连内核 API」的约定）。
3. **懒加载单例**：应用启动不加载内核；首次使用内核功能时才触发加载。
   并发调用 `ensureReady` 共享同一次加载；加载失败后记录错误并直接返回，
   不自动重试，避免反复触发 65 MB wasm 加载。
4. **结果对象模式**：内核层不抛异常，统一返回 `KernelResult<T>`
   （`ok: false` 时携带错误码与信息）；错误码为
   `NOT_READY / INVALID_INPUT / OPERATION_FAILED / UNSUPPORTED / INTERNAL`。
   内核未就绪时所有操作返回 `NOT_READY`，不得静默失败。
5. **绑定名管理**：`occtTypes.ts` 只声明实际用到的绑定；带 `_1/_3/_15` 数字后缀的
   embind 重载名一律标注「实测确认」，新增绑定必须先在集成测试中跑通再用。
6. **wasm 加载路径**：
   - 渲染进程（桌面）：经 IPC `cad:read-wasm` 由主进程读取磁盘上的 wasm 二进制；
   - 浏览器预览：回退为 `fetch('opencascade.wasm?url')`（依赖 Vite 产物名）；
   - 单元测试：`bootstrap.node` 直接读取 node_modules，不依赖构建产物。
7. **STEP 交换**：Emscripten FS 固定使用短路径 `/e.stp`（导出）、`/i.stp`（导入），
   规避 wasm 构建的长文件名缺陷；导入多实体文件按 `solidIndex` 拆分为多个对象。

## 后果

- 桌面安装包与渲染产物包含约 65 MB 的 wasm 文件，应用启动不受影响（懒加载），
  但首次使用草图/特征/布尔/STEP 功能时会有一次内核加载等待；
  状态栏与属性面板通过 `kernelService.subscribe` 显示
  「未加载 / 加载中 / 就绪 / 加载失败」。
- 内核未就绪或求值失败时，特征/实体的显示网格保留旧数据，等下一次同步再替换；
  渲染层不阻塞、不报错，UI 通过内核状态与错误提示告知用户。
- 替换或升级内核只需实现 `GeometryKernel` 接口并调整 `kernelService` 工厂，
  不波及界面与文档结构；升级 opencascade.js 版本时必须重跑
  `tests/unit/occtKernel.test.ts`（21 例解析基准）重新确认绑定名与实参个数。
- 基础几何体（长方体/球/圆柱/圆锥）在阶段 8 仍走阶段 3 的参数化网格与解析公式，
  不强制迁移到内核；`createPrimitive` 内核能力为后续阶段预留。
