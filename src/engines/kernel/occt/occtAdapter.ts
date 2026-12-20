/**
 * OpenCascade 几何内核实现。
 *
 * 这里是**唯一**直接接触 OpenCascade.js 绑定的地方：
 * 所有调用都通过 {@link GeometryKernelAdapter} 暴露给上层，
 * 界面与应用服务不得直接引用本文件导出的实现。
 *
 * 绑定名与实参个数均经过实测确认（详见 docs/decisions/ADR-0010）：
 * - 多态构造器在 embind 中按重载拆成 `_1`、`_2` 等独立类，索引不可臆测；
 * - 多边形轮廓必须用「默认构造 + Add_1 逐点加入 + Close」，
 *   四点构造器 `BRepBuilderAPI_MakePolygon_3` 实测会得到错误拓扑；
 * - 该 wasm 构建对超过约 8 个字符的文件名会错误解释字符串，
 *   因此 STEP 交换固定使用短文件名。
 */

import type { Transform3D, Vec3 } from '../../../core/types/document';
import { composeTransformMatrix } from '../../../core/cad/transform';
import {
  kernelFail,
  kernelOk,
  type GeometryKernel,
  type KernelAxis,
  type KernelBooleanOperation,
  type KernelInfo,
  type KernelMeasurements,
  type KernelMeshData,
  type KernelPrimitiveSpec,
  type KernelProfile,
  type KernelResult,
  type KernelShape,
  type KernelShapeKind,
} from '../types';
import type { OcctModule, OcctPoint, OcctShape, OcctTrsf } from './occtTypes';

/** STEP 交换使用的短文件名（长文件名会被 wasm 构建错误解释）。 */
const STEP_EXPORT_PATH = '/e.stp';
const STEP_IMPORT_PATH = '/i.stp';

/** 网格离散角度（弧度）。 */
const ANGULAR_DEFLECTION = 0.5;

/** 顶点焊接容差（mm）：小于该距离的点视为同一点。 */
const WELD_TOLERANCE = 1e-4;

interface OcctStepStatus {
  readonly IFSelect_ReturnStatus?: Record<string, unknown>;
}

/** 把三维点绕轴旋转，用于坐标变换。 */
function applyTrsf(trsf: OcctTrsf, x: number, y: number, z: number): Vec3 {
  const m00 = trsf.Value(1, 1);
  const m01 = trsf.Value(1, 2);
  const m02 = trsf.Value(1, 3);
  const m10 = trsf.Value(2, 1);
  const m11 = trsf.Value(2, 2);
  const m12 = trsf.Value(2, 3);
  const m20 = trsf.Value(3, 1);
  const m21 = trsf.Value(3, 2);
  const m22 = trsf.Value(3, 3);
  const translation = trsf.TranslationPart();
  return [
    m00 * x + m01 * y + m02 * z + translation.X(),
    m10 * x + m11 * y + m12 * z + translation.Y(),
    m20 * x + m21 * y + m22 * z + translation.Z(),
  ];
}

/** 判断 STEP 操作是否成功。 */
function isStepDone(module: OcctModule, status: unknown): boolean {
  const enumValues = (module as unknown as OcctStepStatus).IFSelect_ReturnStatus;
  if (!enumValues) {
    return true;
  }
  return enumValues['IFSelect_RetDone'] === status;
}

/** OpenCascade 几何内核。 */
export class OcctKernel implements GeometryKernel {
  readonly info: KernelInfo = {
    name: 'OpenCascade',
    version: '7.4.0 (opencascade.js 1.1.1)',
    license: 'LGPL-2.1-only',
  };

  private shapeCounter = 0;

  constructor(private readonly module: OcctModule) {}

  /** 构造内核形状句柄。 */
  private wrap(native: OcctShape, kind: KernelShapeKind): KernelShape {
    this.shapeCounter += 1;
    return {
      id: `kernel-shape-${this.shapeCounter}`,
      kind,
      native,
    };
  }

  createPrimitive(spec: KernelPrimitiveSpec): KernelResult<KernelShape> {
    const module = this.module;
    try {
      switch (spec.type) {
        case 'box': {
          const width = spec.width ?? 0;
          const height = spec.height ?? 0;
          const depth = spec.depth ?? 0;
          if (width <= 0 || height <= 0 || depth <= 0) {
            return kernelFail('INVALID_INPUT', '长方体的长宽高必须大于 0');
          }
          const builder = new module.BRepPrimAPI_MakeBox_1(width, height, depth);
          // OCC 的长方体以一个角点为原点，本软件的几何体一律以中心为原点。
          return this.centered(builder.Shape(), [-width / 2, -height / 2, -depth / 2]);
        }
        case 'sphere': {
          const radius = spec.radius ?? 0;
          if (radius <= 0) {
            return kernelFail('INVALID_INPUT', '球体半径必须大于 0');
          }
          const builder = new module.BRepPrimAPI_MakeSphere_1(radius);
          return kernelOk(this.wrap(builder.Shape(), 'solid'));
        }
        case 'cylinder': {
          const radius = spec.radius ?? 0;
          const height = spec.height ?? 0;
          if (radius <= 0 || height <= 0) {
            return kernelFail('INVALID_INPUT', '圆柱体的半径与高度必须大于 0');
          }
          const builder = new module.BRepPrimAPI_MakeCylinder_1(radius, height);
          // OCC 的圆柱体以底面圆心为原点，需要下移半个高度才能与显示网格一致。
          return this.centered(builder.Shape(), [0, 0, -height / 2]);
        }
        case 'cone': {
          const radius = spec.radius ?? 0;
          const height = spec.height ?? 0;
          if (radius <= 0 || height <= 0) {
            return kernelFail('INVALID_INPUT', '圆锥体的半径与高度必须大于 0');
          }
          // OCC 的圆锥构造器接收上下两个半径：底半径为 R、顶半径为 0 得到正圆锥。
          const builder = new module.BRepPrimAPI_MakeCone_1(radius, 0, height);
          return this.centered(builder.Shape(), [0, 0, -height / 2]);
        }
        default: {
          const exhaustive: never = spec.type;
          return kernelFail('UNSUPPORTED', `不支持的几何体类型：${String(exhaustive)}`);
        }
      }
    } catch (error) {
      return kernelFail('OPERATION_FAILED', '创建基础实体失败', describeError(error));
    }
  }

  /** 把形状平移到以中心为原点的位置。 */
  private centered(shape: OcctShape, offset: Vec3): KernelResult<KernelShape> {
    const module = this.module;
    try {
      const trsf = new module.gp_Trsf_1();
      trsf.SetValues(1, 0, 0, offset[0], 0, 1, 0, offset[1], 0, 0, 1, offset[2]);
      const builder = new module.BRepBuilderAPI_Transform_2(shape, trsf, true);
      return kernelOk(this.wrap(builder.Shape(), 'solid'));
    } catch (error) {
      return kernelFail('OPERATION_FAILED', '几何体居中失败', describeError(error));
    }
  }

  booleanOperation(
    operation: KernelBooleanOperation,
    first: KernelShape,
    second: KernelShape,
  ): KernelResult<KernelShape> {
    const module = this.module;
    try {
      const a = first.native as OcctShape;
      const b = second.native as OcctShape;
      let builder;
      switch (operation) {
        case 'union':
          builder = new module.BRepAlgoAPI_Fuse_3(a, b);
          break;
        case 'difference':
          builder = new module.BRepAlgoAPI_Cut_3(a, b);
          break;
        case 'intersection':
          builder = new module.BRepAlgoAPI_Common_3(a, b);
          break;
        default: {
          const exhaustive: never = operation;
          return kernelFail('UNSUPPORTED', `不支持的布尔运算：${String(exhaustive)}`);
        }
      }
      builder.Build();
      if (!builder.IsDone()) {
        return kernelFail('OPERATION_FAILED', '布尔运算失败：两个实体没有产生有效结果');
      }
      const shape = builder.Shape();
      if (shape.IsNull()) {
        return kernelFail('OPERATION_FAILED', '布尔运算结果为空：两个实体可能没有公共体积');
      }
      // 相交但不重叠的实体在 OCC 中会得到「空」的结果而不是失败，
      // 这里用体积判定并给出明确错误，避免界面出现体积为 0 的幽灵实体。
      const volume = this.volumeOf(shape);
      if (volume <= 1e-9) {
        return kernelFail('OPERATION_FAILED', '布尔运算没有得到有效体积：两个实体没有公共区域');
      }
      return kernelOk(this.wrap(shape, 'compound'));
    } catch (error) {
      return kernelFail('OPERATION_FAILED', '布尔运算失败', describeError(error));
    }
  }

  extrude(profile: KernelProfile, distance: number, direction: Vec3): KernelResult<KernelShape> {
    const module = this.module;
    if (!Number.isFinite(distance) || distance <= 0) {
      return kernelFail('INVALID_INPUT', '拉伸距离必须大于 0');
    }
    const face = this.buildFace(profile);
    if (!face.ok) {
      return face;
    }
    try {
      const vector = new module.gp_Vec_4(
        direction[0] * distance,
        direction[1] * distance,
        direction[2] * distance,
      );
      const prism = new module.BRepPrimAPI_MakePrism_1(face.value, vector, false, true);
      if (!prism.IsDone()) {
        return kernelFail('OPERATION_FAILED', '拉伸失败：轮廓可能退化或与拉伸方向平行');
      }
      let shape = prism.Shape();

      // 内轮廓按「拉伸后切除」处理：实体级布尔在 OCC 中最稳定。
      const holes = profile.kind === 'loop' ? (profile.holes ?? []) : [];
      for (const hole of holes) {
        const holeFace = this.buildFace({ kind: 'loop', points: hole });
        if (!holeFace.ok) {
          return holeFace;
        }
        const holePrism = new module.BRepPrimAPI_MakePrism_1(holeFace.value, vector, false, true);
        if (!holePrism.IsDone()) {
          return kernelFail('OPERATION_FAILED', '拉伸失败：内轮廓无法生成切除体');
        }
        const cut = new module.BRepAlgoAPI_Cut_3(shape, holePrism.Shape());
        cut.Build();
        if (!cut.IsDone()) {
          return kernelFail('OPERATION_FAILED', '拉伸失败：内轮廓切除失败');
        }
        shape = cut.Shape();
      }

      return kernelOk(this.wrap(shape, 'solid'));
    } catch (error) {
      return kernelFail('OPERATION_FAILED', '拉伸失败', describeError(error));
    }
  }

  transform(shape: KernelShape, transform: Transform3D): KernelResult<KernelShape> {
    const module = this.module;
    try {
      const matrix = composeTransformMatrix(transform);
      const trsf = new module.gp_Trsf_1();
      trsf.SetValues(
        matrix[0][0],
        matrix[0][1],
        matrix[0][2],
        transform.position[0],
        matrix[1][0],
        matrix[1][1],
        matrix[1][2],
        transform.position[1],
        matrix[2][0],
        matrix[2][1],
        matrix[2][2],
        transform.position[2],
      );
      const builder = new module.BRepBuilderAPI_Transform_2(shape.native as OcctShape, trsf, true);
      return kernelOk(this.wrap(builder.Shape(), shape.kind));
    } catch (error) {
      return kernelFail('OPERATION_FAILED', '应用变换失败', describeError(error));
    }
  }

  revolve(profile: KernelProfile, axis: KernelAxis, angleDeg: number): KernelResult<KernelShape> {
    const module = this.module;
    if (!Number.isFinite(angleDeg) || Math.abs(angleDeg) <= 0) {
      return kernelFail('INVALID_INPUT', '旋转角度必须大于 0');
    }
    const face = this.buildFace(profile);
    if (!face.ok) {
      return face;
    }
    try {
      const axisDirection = new module.gp_Dir_4(
        axis.direction[0],
        axis.direction[1],
        axis.direction[2],
      );
      const axisLine = new module.gp_Ax1_2(
        new module.gp_Pnt_3(axis.point[0], axis.point[1], axis.point[2]),
        axisDirection,
      );
      const revol = new module.BRepPrimAPI_MakeRevol_1(
        face.value,
        axisLine,
        (angleDeg * Math.PI) / 180,
        true,
      );
      if (!revol.IsDone()) {
        return kernelFail('OPERATION_FAILED', '旋转失败：轮廓可能与旋转轴重合');
      }
      return kernelOk(this.wrap(revol.Shape(), 'solid'));
    } catch (error) {
      return kernelFail('OPERATION_FAILED', '旋转失败', describeError(error));
    }
  }

  /** 由草图轮廓构造面。 */
  private buildFace(profile: KernelProfile): KernelResult<OcctShape> {
    const module = this.module;
    try {
      if (profile.kind === 'loop') {
        if (profile.points.length < 3) {
          return kernelFail('INVALID_INPUT', '轮廓至少需要 3 个顶点');
        }
        // 注意：必须用默认构造 + Add_1 逐点加入，
        // 四点构造器实测会生成错误拓扑。
        const polygon = new module.BRepBuilderAPI_MakePolygon_1();
        for (const point of profile.points) {
          polygon.Add_1(new module.gp_Pnt_3(point[0], point[1], point[2]));
        }
        polygon.Close();
        const face = new module.BRepBuilderAPI_MakeFace_15(polygon.Wire(), true).Face();
        if (face.IsNull()) {
          return kernelFail('INVALID_INPUT', '轮廓无法构成有效平面');
        }
        return kernelOk(face);
      }

      const axisDirection = this.axisVector(profile.axis);
      const axis = new module.gp_Ax2_3(
        new module.gp_Pnt_3(profile.center[0], profile.center[1], profile.center[2]),
        new module.gp_Dir_4(axisDirection[0], axisDirection[1], axisDirection[2]),
      );
      const circle = new module.gp_Circ_2(axis, profile.radius);
      const edge = new module.BRepBuilderAPI_MakeEdge_9(circle, 0, Math.PI * 2).Edge();
      const wire = new module.BRepBuilderAPI_MakeWire_2(edge).Wire();
      const face = new module.BRepBuilderAPI_MakeFace_15(wire, false).Face();
      if (face.IsNull()) {
        return kernelFail('INVALID_INPUT', '圆形轮廓无法构成有效平面');
      }
      return kernelOk(face);
    } catch (error) {
      return kernelFail('INVALID_INPUT', '构造轮廓失败', describeError(error));
    }
  }

  /** 圆形轮廓所在平面的法向。 */
  private axisVector(axis: 'x' | 'y' | 'z'): Vec3 {
    if (axis === 'x') {
      return [1, 0, 0];
    }
    if (axis === 'y') {
      return [0, 1, 0];
    }
    return [0, 0, 1];
  }

  /** 读取形状体积（失败时返回 0）。 */
  private volumeOf(shape: OcctShape): number {
    try {
      const props = new this.module.GProp_GProps_1();
      this.module.BRepGProp.VolumeProperties_1(shape, props, false, false, false);
      return props.Mass();
    } catch {
      return 0;
    }
  }

  measure(shape: KernelShape): KernelResult<KernelMeasurements> {
    const module = this.module;
    try {
      const native = shape.native as OcctShape;
      const volumeProps = new module.GProp_GProps_1();
      module.BRepGProp.VolumeProperties_1(native, volumeProps, false, false, false);
      const surfaceProps = new module.GProp_GProps_1();
      module.BRepGProp.SurfaceProperties_1(native, surfaceProps, false, false);
      const center = volumeProps.CentreOfMass();
      return kernelOk({
        volume: volumeProps.Mass(),
        surfaceArea: surfaceProps.Mass(),
        centerOfMass: [center.X(), center.Y(), center.Z()],
      });
    } catch (error) {
      return kernelFail('OPERATION_FAILED', '读取几何量失败', describeError(error));
    }
  }

  tessellate(shape: KernelShape, deflection: number): KernelResult<KernelMeshData> {
    const module = this.module;
    const linearDeflection = Number.isFinite(deflection) && deflection > 0 ? deflection : 0.1;
    try {
      const native = shape.native as OcctShape;
      new module.BRepMesh_IncrementalMesh_2(
        native,
        linearDeflection,
        false,
        ANGULAR_DEFLECTION,
        false,
      );

      const positions: number[] = [];
      const normals: number[] = [];
      const indices: number[] = [];
      const vertexIndex = new Map<string, number>();
      const location = new module.TopLoc_Location_1();
      const explorer = new module.TopExp_Explorer_2(
        native,
        module.TopAbs_ShapeEnum.TopAbs_FACE,
        module.TopAbs_ShapeEnum.TopAbs_SHAPE,
      );

      while (explorer.More()) {
        const face = module.TopoDS.Face_1(explorer.Current());
        const handle = module.BRep_Tool.Triangulation(face, location);
        if (handle) {
          const triangulation = handle.get ? handle.get() : handle;
          const transform = location.Transformation();
          const nodeMap = new Map<number, number>();
          const nodeCount = triangulation.NbNodes();
          for (let index = 1; index <= nodeCount; index += 1) {
            const point: OcctPoint = triangulation.Node(index);
            const world = applyTrsf(transform, point.X(), point.Y(), point.Z());
            const key = weldKey(world);
            let vertex = vertexIndex.get(key);
            if (vertex === undefined) {
              vertex = positions.length / 3;
              vertexIndex.set(key, vertex);
              positions.push(world[0], world[1], world[2]);
              normals.push(0, 0, 0);
            }
            nodeMap.set(index, vertex);
          }
          const triangleCount = triangulation.NbTriangles();
          for (let index = 1; index <= triangleCount; index += 1) {
            const triangle = triangulation.Triangle(index);
            const a = nodeMap.get(triangle.Value(1));
            const b = nodeMap.get(triangle.Value(2));
            const c = nodeMap.get(triangle.Value(3));
            if (a === undefined || b === undefined || c === undefined) {
              continue;
            }
            indices.push(a, b, c);
            accumulateNormal(
              normals,
              positions,
              a,
              b,
              c,
            );
          }
        }
        explorer.Next();
      }

      normalizeNormals(normals);

      return kernelOk({
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        indices: new Uint32Array(indices),
        triangleCount: indices.length / 3,
        vertexCount: positions.length / 3,
      });
    } catch (error) {
      return kernelFail('OPERATION_FAILED', '生成显示网格失败', describeError(error));
    }
  }

  exportStep(shape: KernelShape): KernelResult<string> {
    const module = this.module;
    try {
      const writer = new module.STEPControl_Writer_1();
      const transferred = writer.Transfer(
        shape.native as OcctShape,
        module.STEPControl_StepModelType.STEPControl_AsIs,
        true,
      );
      if (!isStepDone(module, transferred)) {
        return kernelFail('OPERATION_FAILED', 'STEP 导出失败：几何数据无法转换');
      }
      const status = writer.Write(STEP_EXPORT_PATH);
      if (!isStepDone(module, status)) {
        return kernelFail('OPERATION_FAILED', 'STEP 导出失败：文件写入未完成');
      }
      const text = module.FS.readFile(STEP_EXPORT_PATH, { encoding: 'utf8' });
      return kernelOk(text);
    } catch (error) {
      return kernelFail('OPERATION_FAILED', 'STEP 导出失败', describeError(error));
    } finally {
      this.removeStepFile(STEP_EXPORT_PATH);
    }
  }

  importStep(text: string): KernelResult<KernelShape[]> {
    const module = this.module;
    if (!text || text.trim() === '') {
      return kernelFail('INVALID_INPUT', 'STEP 文件内容为空');
    }
    try {
      module.FS.writeFile(STEP_IMPORT_PATH, text);
      const reader = new module.STEPControl_Reader_1();
      const status = reader.ReadFile(STEP_IMPORT_PATH);
      if (!isStepDone(module, status)) {
        return kernelFail('OPERATION_FAILED', 'STEP 导入失败：文件格式无法解析');
      }
      reader.TransferRoots();
      const count = reader.NbShapes();
      if (count <= 0) {
        return kernelFail('OPERATION_FAILED', 'STEP 导入失败：文件中没有可用的形状');
      }
      const native = reader.OneShape();
      const shapes = this.splitSolids(native);
      return kernelOk(shapes.map((item) => this.wrap(item, 'solid')));
    } catch (error) {
      return kernelFail('OPERATION_FAILED', 'STEP 导入失败', describeError(error));
    } finally {
      this.removeStepFile(STEP_IMPORT_PATH);
    }
  }

  /** 把复合形状拆成单个实体。 */
  private splitSolids(shape: OcctShape): OcctShape[] {
    const module = this.module;
    const solids: OcctShape[] = [];
    try {
      const explorer = new module.TopExp_Explorer_2(
        shape,
        module.TopAbs_ShapeEnum.TopAbs_SOLID,
        module.TopAbs_ShapeEnum.TopAbs_SHAPE,
      );
      while (explorer.More()) {
        solids.push(explorer.Current());
        explorer.Next();
      }
    } catch {
      // 没有实体枚举时退回整体形状。
    }
    return solids.length > 0 ? solids : [shape];
  }

  /** 删除 STEP 交换用的临时文件。 */
  private removeStepFile(path: string): void {
    try {
      this.module.FS.unlink(path);
    } catch {
      // 文件不存在时无需处理。
    }
  }

  dispose(): void {
    // OpenCascade 的对象由其内部内存池管理，释放模块即可回收全部资源。
  }
}

/** 顶点焊接键。 */
function weldKey(point: Vec3): string {
  const factor = 1 / WELD_TOLERANCE;
  return `${Math.round(point[0] * factor)}:${Math.round(point[1] * factor)}:${Math.round(
    point[2] * factor,
  )}`;
}

/** 累加三角形法线到顶点（面积加权）。 */
function accumulateNormal(
  normals: number[],
  positions: number[],
  a: number,
  b: number,
  c: number,
): void {
  const ax = positions[a * 3];
  const ay = positions[a * 3 + 1];
  const az = positions[a * 3 + 2];
  const bx = positions[b * 3];
  const by = positions[b * 3 + 1];
  const bz = positions[b * 3 + 2];
  const cx = positions[c * 3];
  const cy = positions[c * 3 + 1];
  const cz = positions[c * 3 + 2];
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  normals[a * 3] += nx;
  normals[a * 3 + 1] += ny;
  normals[a * 3 + 2] += nz;
  normals[b * 3] += nx;
  normals[b * 3 + 1] += ny;
  normals[b * 3 + 2] += nz;
  normals[c * 3] += nx;
  normals[c * 3 + 1] += ny;
  normals[c * 3 + 2] += nz;
}

/** 归一化顶点法线。 */
function normalizeNormals(normals: number[]): void {
  for (let index = 0; index < normals.length; index += 3) {
    const x = normals[index];
    const y = normals[index + 1];
    const z = normals[index + 2];
    const length = Math.hypot(x, y, z);
    if (length > 1e-12) {
      normals[index] = x / length;
      normals[index + 1] = y / length;
      normals[index + 2] = z / length;
    } else {
      normals[index] = 0;
      normals[index + 1] = 0;
      normals[index + 2] = 1;
    }
  }
}

/** 提取错误信息。 */
function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
