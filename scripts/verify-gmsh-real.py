#!/usr/bin/env python3
"""用真实 Gmsh 内核生成 MSH 2.2 网格，供阶段 9 集成验收使用。

用法（需先安装 gmsh Python 包：python -m pip install gmsh）：
    python scripts/verify-gmsh-real.py <output.msh>
    EM3D_GMSH_MSH=<output.msh> npm test -- tests/integration/gmshReal.test.ts

脚本同时写出同名 .step 文件，便于对照检查 CAD → 网格的数据来源。
"""

import os
import sys


def main() -> int:
    if len(sys.argv) != 2:
        print("用法：python scripts/verify-gmsh-real.py <output.msh>", file=sys.stderr)
        return 2
    output = os.path.abspath(sys.argv[1])
    step_output = os.path.splitext(output)[0] + ".step"

    try:
        import gmsh
    except ImportError:
        print(
            "未安装 gmsh Python 包。请先运行：python -m pip install gmsh",
            file=sys.stderr,
        )
        return 2

    gmsh.initialize()
    try:
        gmsh.model.add("em3d-verification-box")
        gmsh.model.occ.addBox(0, 0, 0, 10, 5, 2)
        gmsh.model.occ.synchronize()
        gmsh.option.setNumber("Mesh.MeshSizeMax", 2.0)
        gmsh.option.setNumber("Mesh.MshFileVersion", 2.2)
        gmsh.model.mesh.generate(3)
        gmsh.write(output)
        gmsh.write(step_output)
    finally:
        gmsh.finalize()

    print(f"MSH: {output}")
    print(f"STEP: {step_output}")
    print(
        "接下来运行：EM3D_GMSH_MSH=<上面的 MSH 路径> "
        "npm test -- tests/integration/gmshReal.test.ts"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
