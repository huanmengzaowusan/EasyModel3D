/**
 * 草图模块统一出口。
 *
 * 说明：`SketchSolveResult` 由 solver.ts 显式导出（与 types.ts 中的同名类型结构一致），
 * 显式导出优先于 `export *`，避免同名成员歧义。
 */

export * from './types';
export {
  createFixConstraint,
  evaluateConstraint,
  solveSketch,
  type FixConstraint,
  type SketchSolveOptions,
  type SketchSolveResult,
} from './solver';
export {
  buildSketchViewBox,
  clientToSketchPoint,
  computeSketchBounds,
  createConstraintDraft,
  listSketchPoints,
  type SketchBounds,
  type SketchConstraintDraft,
  type SketchPointHandle,
  type SketchViewBox,
} from './view';
