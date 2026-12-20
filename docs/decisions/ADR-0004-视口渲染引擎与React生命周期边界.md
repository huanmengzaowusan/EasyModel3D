# ADR-0004：视口渲染引擎与 React 生命周期的边界

- 状态：已接受
- 日期：2026-12-20
- 相关决策：[ADR-0003](ADR-0003-渲染引擎与几何内核的职责边界.md)

## 背景

阶段 2 引入 Three.js 后，最容易出现的做法是把三维逻辑直接写进 React 组件：
每次渲染都重建场景、渲染循环无法停止、组件卸载后 GPU 资源持续泄漏。
这些缺陷在开发期不容易暴露，但在长时间运行或反复打开关闭面板后会逐渐累积。

同时，单元测试环境（jsdom）没有 WebGL 实现，直接构造 `THREE.WebGLRenderer` 会失败，
如果引擎与界面强耦合，就无法在没有显卡的环境里验证渲染循环与资源释放逻辑。

## 决策

1. 全部三维逻辑收敛到 `src/engines/renderer`，对外只暴露 `ViewportEngine` 类。
2. `ViewportEngine` 独占 Scene、Camera、Renderer、OrbitControls、灯光、网格、坐标轴与渲染循环的生命周期；
   `dispose()` 负责取消 `requestAnimationFrame`、断开 ResizeObserver、释放控制器、
   遍历释放几何体与材质、销毁渲染器并移除画布。
3. React 组件（`src/components/Viewport/Viewport.tsx`）只在 `useEffect` 中创建与销毁引擎，
   不直接访问 `scene`、`camera` 等渲染对象。
4. 渲染表面抽象为 `RendererSurface` 接口，引擎通过 `createRenderer` 选项注入；
   单元测试注入轻量替身，即可在 jsdom 中完整验证挂载、resize 与释放逻辑。
5. 界面与命令层通过应用服务 `src/modules/viewport/viewportController.ts` 操作视口，
   不直接持有引擎实例，调用方向保持「命令 → 服务 → 引擎」单向。
6. 容器尺寸变化用 `ResizeObserver` 监听，环境不支持时回退到 `window.resize` 事件，
   两条路径在释放时都必须解除监听。
7. 引擎创建失败（WebGL 不可用）时保留场景与相机，但不启动渲染循环，
   并向界面回传明确错误，由界面显示可读的错误提示，而不是静默白屏。

## 后果

- 引擎可以脱离 React 单独测试，阶段 3 把模型对象挂到 `contentRoot` 时不需要改动界面代码。
- 多了一层间接（组件 → 控制器 → 引擎），换来清晰的职责边界与可测试性。
- WebGL 不可用时用户看到明确错误卡片，而不是空白视口。
