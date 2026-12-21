/**
 * OpenCascade.js 绑定的最小类型声明。
 *
 * 只声明本项目实际使用到的类与方法，避免 `any` 扩散；
 * 未声明的方法不会被调用，绑定名与实参个数以实测结果为准
 * （详见 docs/decisions/ADR-0010）。
 */

export interface OcctPoint {
  X(): number;
  Y(): number;
  Z(): number;
}

export interface OcctVector {
  X(): number;
  Y(): number;
  Z(): number;
}

export interface OcctXYZ {
  X(): number;
  Y(): number;
  Z(): number;
}

export interface OcctTrsf {
  Value(row: number, column: number): number;
  TranslationPart(): OcctXYZ;
}

export interface OcctShape {
  IsNull(): boolean;
}

export interface OcctShapeBuilder {
  Shape(): OcctShape;
  IsDone(): boolean;
  Build(): void;
}

export interface OcctGProps {
  Mass(): number;
  CentreOfMass(): OcctPoint;
}

export interface OcctTriangle {
  Value(index: number): number;
}

export interface OcctTriangulation {
  NbNodes(): number;
  NbTriangles(): number;
  Node(index: number): OcctPoint;
  Triangle(index: number): OcctTriangle;
}

/** 三角剖分句柄：不同构建可能返回句柄或直接对象。 */
export type OcctTriangulationHandle = OcctTriangulation & { get?: () => OcctTriangulation };

export interface OcctLocation {
  Transformation(): OcctTrsf;
}

/** OpenCascade 模块的最小接口。 */
export interface OcctModule {
  readonly FS: {
    readFile(path: string, options?: { encoding?: string }): string;
    writeFile(path: string, data: string): void;
    readdir(path: string): string[];
    unlink(path: string): void;
  };

  /** STEP 操作返回状态枚举。 */
  readonly IFSelect_ReturnStatus?: Record<string, unknown>;

  readonly gp_Pnt_3: new (x: number, y: number, z: number) => OcctPoint;
  readonly gp_Vec_4: new (x: number, y: number, z: number) => OcctVector;
  readonly gp_Dir_4: new (x: number, y: number, z: number) => OcctVector;
  readonly gp_Ax1_2: new (origin: OcctPoint, direction: OcctVector) => unknown;
  readonly gp_Ax2_3: new (origin: OcctPoint, direction: OcctVector) => unknown;
  readonly gp_Circ_2: new (axis: unknown, radius: number) => unknown;
  readonly gp_Trsf_1: new () => OcctTrsf & {
    SetValues(
      a11: number,
      a12: number,
      a13: number,
      a14: number,
      a21: number,
      a22: number,
      a23: number,
      a24: number,
      a31: number,
      a32: number,
      a33: number,
      a34: number,
    ): void;
  };
  readonly BRepBuilderAPI_Transform_2: new (
    shape: OcctShape,
    transform: OcctTrsf,
    copy: boolean,
  ) => { Shape(): OcctShape };
  readonly TopLoc_Location_1: new () => OcctLocation;

  readonly BRepPrimAPI_MakeBox_1: new (dx: number, dy: number, dz: number) => OcctShapeBuilder;
  readonly BRepPrimAPI_MakeSphere_1: new (radius: number) => OcctShapeBuilder;
  readonly BRepPrimAPI_MakeCylinder_1: new (radius: number, height: number) => OcctShapeBuilder;
  readonly BRepPrimAPI_MakeCone_1: new (
    radius1: number,
    radius2: number,
    height: number,
  ) => OcctShapeBuilder;
  readonly BRepPrimAPI_MakePrism_1: new (
    shape: OcctShape,
    vector: OcctVector,
    copy: boolean,
    canonize: boolean,
  ) => OcctShapeBuilder;
  readonly BRepPrimAPI_MakeRevol_1: new (
    shape: OcctShape,
    axis: unknown,
    angle: number,
    copy: boolean,
  ) => OcctShapeBuilder;

  readonly BRepAlgoAPI_Fuse_3: new (first: OcctShape, second: OcctShape) => OcctShapeBuilder;
  readonly BRepAlgoAPI_Cut_3: new (first: OcctShape, second: OcctShape) => OcctShapeBuilder;
  readonly BRepAlgoAPI_Common_3: new (first: OcctShape, second: OcctShape) => OcctShapeBuilder;

  readonly BRepBuilderAPI_MakePolygon_1: new () => {
    Add_1(point: OcctPoint): void;
    Close(): void;
    Wire(): OcctShape;
  };
  readonly BRepBuilderAPI_MakeFace_15: new (
    wire: OcctShape,
    onlyPlane: boolean,
  ) => {
    Face(): OcctShape;
  };
  readonly BRepBuilderAPI_MakeEdge_9: new (
    circle: unknown,
    angle1: number,
    angle2: number,
  ) => { Edge(): OcctShape };
  readonly BRepBuilderAPI_MakeWire_2: new (edge: OcctShape) => { Wire(): OcctShape };

  readonly BRepMesh_IncrementalMesh_2: new (
    shape: OcctShape,
    linearDeflection: number,
    isRelative: boolean,
    angularDeflection: number,
    isInParallel: boolean,
  ) => void;

  readonly TopExp_Explorer_2: new (
    shape: OcctShape,
    toFind: unknown,
    toAvoid: unknown,
  ) => {
    More(): boolean;
    Next(): void;
    Current(): OcctShape;
  };
  readonly TopoDS: {
    Face_1(shape: OcctShape): OcctShape;
  };
  readonly BRep_Tool: {
    Triangulation(face: OcctShape, location: OcctLocation): OcctTriangulationHandle | null;
  };

  readonly GProp_GProps_1: new () => OcctGProps;
  readonly BRepGProp: {
    VolumeProperties_1(
      shape: OcctShape,
      props: OcctGProps,
      onlyClosed: boolean,
      skipShared: boolean,
      useTriangulation: boolean,
    ): void;
    SurfaceProperties_1(
      shape: OcctShape,
      props: OcctGProps,
      onlyClosed: boolean,
      skipShared: boolean,
    ): void;
  };

  readonly STEPControl_Writer_1: new () => {
    Transfer(shape: OcctShape, mode: unknown, withAutomaticName: boolean): unknown;
    Write(path: string): unknown;
  };
  readonly STEPControl_Reader_1: new () => {
    ReadFile(path: string): unknown;
    TransferRoots(): number;
    NbShapes(): number;
    OneShape(): OcctShape;
  };
  readonly STEPControl_StepModelType: {
    STEPControl_AsIs: unknown;
  };
  readonly TopAbs_ShapeEnum: {
    TopAbs_FACE: unknown;
    TopAbs_SOLID: unknown;
    TopAbs_SHAPE: unknown;
  };
}

/** OpenCascade 工厂函数。 */
export type OcctFactory = (config?: {
  wasmBinary?: Uint8Array;
  locateFile?: (path: string) => string;
  print?: (...args: unknown[]) => void;
  printErr?: (...args: unknown[]) => void;
}) => Promise<OcctModule>;
