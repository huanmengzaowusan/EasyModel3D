/**
 * 分析前处理对话框（阶段 9）。
 *
 * 在这里完成：Gmsh 状态检查 → 网格生成 → 网格质量查看 →
 * 面组约束/载荷定义 → 分析工况保存与就绪性检查。
 * 所有修改通过应用服务落到工程文档；对话框不直接拼装求解器输入。
 */

import { useEffect, useMemo, useState } from 'react';
import type { SimulationCase } from '../../core/simulation/types';
import {
  addFixedSupport,
  addForceLoad,
  addPressureLoad,
  describeBoundaryCondition,
  describeLoad,
  removeCaseItem,
} from '../../core/simulation/caseEditor';
import { isMeshObject, type ProjectDocument } from '../../core/types/document';
import {
  checkGmsh,
  generateMeshForObject,
  listMeshSourceObjects,
  type GmshStatus,
} from '../../modules/simulation/meshService';
import {
  createCaseForMesh,
  deleteCase,
  duplicateCase,
  ensureCaseForMesh,
  getActiveCase,
  getCaseById,
  listCases,
  renameCase,
  saveSimulationCase,
  setActiveCase,
  validateCurrentCase,
} from '../../modules/simulation/caseService';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import { Modal } from '../common/Modal';
import './AnalysisDialog.css';

export interface AnalysisDialogProps {
  onClose: () => void;
}

/** 网格来源下拉项的初始值。 */
function defaultSourceId(document: ProjectDocument, selectedObjectId: string | null): string {
  const sources = listMeshSourceObjects(document);
  const selected = sources.find((object) => object.id === selectedObjectId);
  return selected?.id ?? sources[0]?.id ?? '';
}

/** 格式化用于显示的数字（不篡改原始工程数据）。 */
function displayNumber(value: number, digits = 4): string {
  if (!Number.isFinite(value)) {
    return '-';
  }
  return String(Number(value.toFixed(digits)));
}

export function AnalysisDialog({ onClose }: AnalysisDialogProps) {
  const document = useDocumentStore((state) => state.document);
  const selectedObjectId = useDocumentStore((state) => state.selectedObjectId);
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);
  const selectObject = useDocumentStore((state) => state.selectObject);

  const sources = useMemo(() => listMeshSourceObjects(document), [document]);
  const [gmsh, setGmsh] = useState<GmshStatus | null>(null);
  const [sourceId, setSourceId] = useState(() => defaultSourceId(document, selectedObjectId));
  const [elementSize, setElementSize] = useState('5');
  const [gmshPath, setGmshPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [log, setLog] = useState<string | null>(null);
  const [draft, setDraft] = useState<SimulationCase | null>(getActiveCase());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [selectedFaces, setSelectedFaces] = useState<number[]>([]);
  const [forceText, setForceText] = useState('0, 0, -1000');
  const [pressureText, setPressureText] = useState('1');

  useEffect(() => {
    void checkGmsh().then(setGmsh);
  }, []);

  // 工况被外部改动（打开工程、切换工况、其它面板）时同步草稿到激活工况。
  useEffect(() => {
    setDraft(getActiveCase());
  }, [document.simulation]);

  const meshObject = useMemo(() => {
    if (!draft) {
      return null;
    }
    const object = document.objects.find((item) => item.id === draft.meshObjectId);
    return object && isMeshObject(object) ? object : null;
  }, [document.objects, draft]);

  const surfaceGroups = meshObject?.mesh.surfaceGroups ?? [];

  // 就绪性校验针对正在编辑的草稿（未保存的新工况也能看到问题清单）。
  const validationDocument = useMemo(() => {
    if (!draft) {
      return document;
    }
    const simState = document.simulation ?? { cases: [], results: [] };
    const cases = simState.cases.some((item) => item.id === draft.id)
      ? simState.cases.map((item) => (item.id === draft.id ? draft : item))
      : [...simState.cases, draft];
    return { ...document, simulation: { ...simState, activeCaseId: draft.id, cases } };
  }, [document, draft]);

  const validation = useMemo(
    () => validateCurrentCase(validationDocument),
    [validationDocument],
  );

  // 工况列表来自应用服务（内部读取 store）；document 变化时本组件已重渲染，直接计算。
  const cases = listCases();
  const caseStatuses = useMemo(() => {
    const statuses = new Map<string, string>();
    for (const item of cases) {
      const patched = {
        ...validationDocument,
        simulation: {
          ...(validationDocument.simulation ?? { cases: [], results: [] }),
          activeCaseId: item.id,
          cases: [item],
        },
      };
      const result = validateCurrentCase(patched);
      if (!result.created) {
        statuses.set(item.id, '未检查');
      } else if (result.ready) {
        statuses.set(item.id, '就绪');
      } else {
        statuses.set(item.id, `未就绪（${result.errors.length} 个问题）`);
      }
    }
    return statuses;
  }, [cases, validationDocument]);

  const meshNameOf = (meshObjectId: string) => {
    const object = document.objects.find((item) => item.id === meshObjectId);
    return object ? object.name : '（网格已删除）';
  };

  const report = (result: { errors: string[]; warnings?: string[] }) => {
    setErrors(result.errors);
    setWarnings(result.warnings ?? []);
    if (result.errors.length > 0) {
      setStatusMessage(result.errors.join('；'), 'warning');
    } else {
      setStatusMessage('前处理操作完成', 'success');
    }
  };

  const handleGenerate = async () => {
    const size = Number.parseFloat(elementSize);
    if (!Number.isFinite(size) || size <= 0) {
      setErrors(['单元尺寸必须是大于 0 的数字（mm）']);
      return;
    }
    if (!sourceId) {
      setErrors(['请先选择要划分网格的实体对象']);
      return;
    }
    setBusy(true);
    setErrors([]);
    setWarnings([]);
    setLog(null);
    try {
      const result = await generateMeshForObject(sourceId, size, {
        ...(gmshPath.trim() ? { gmshPath: gmshPath.trim() } : {}),
        ...(meshObject ? { replaceMeshObjectId: meshObject.id } : {}),
      });
      report(result);
      setLog(result.log ?? null);
      if (result.ok && result.meshObject) {
        setDraft(ensureCaseForMesh(result.meshObject.id));
        setSelectedFaces([]);
        selectObject(result.meshObject.id);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleFace = (tag: number) => {
    setSelectedFaces((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  };

  const mutateDraft = (next: SimulationCase | null) => {
    if (next) {
      setDraft(next);
    }
  };

  const handleAddSupport = () => {
    if (!draft) {
      setErrors(['请先生成网格']);
      return;
    }
    if (selectedFaces.length === 0) {
      setErrors(['请先选择面组再添加固定约束']);
      return;
    }
    setErrors([]);
    mutateDraft(addFixedSupport(draft, selectedFaces));
  };

  const handleAddForce = () => {
    if (!draft) {
      setErrors(['请先生成网格']);
      return;
    }
    const components = forceText.split(',').map((value) => Number.parseFloat(value.trim()));
    if (components.length !== 3 || !components.every((value) => Number.isFinite(value))) {
      setErrors(['集中力需要三个以逗号分隔的数字：Fx, Fy, Fz（N）']);
      return;
    }
    const next = addForceLoad(draft, selectedFaces, [components[0], components[1], components[2]]);
    if (!next) {
      setErrors(['请先选择面组再添加载荷']);
      return;
    }
    setErrors([]);
    mutateDraft(next);
  };

  const handleAddPressure = () => {
    if (!draft) {
      setErrors(['请先生成网格']);
      return;
    }
    const value = Number.parseFloat(pressureText);
    if (!Number.isFinite(value) || value <= 0) {
      setErrors(['压力必须是大于 0 的数字（MPa）']);
      return;
    }
    const next = addPressureLoad(draft, selectedFaces, value);
    if (!next) {
      setErrors(['请先选择面组再添加载荷']);
      return;
    }
    setErrors([]);
    mutateDraft(next);
  };

  const handleSaveCase = () => {
    if (!draft) {
      setErrors(['请先生成网格或选中已有网格对象']);
      return;
    }
    const result = saveSimulationCase(draft);
    report(result);
    if (result.ok && result.savedCase) {
      setDraft(result.savedCase);
    }
  };

  const handleRemoveItem = (itemId: string) => {
    if (draft) {
      mutateDraft(removeCaseItem(draft, itemId));
    }
  };

  const handleCreateCase = () => {
    if (!meshObject) {
      setErrors(['请先生成网格，再创建工况']);
      return;
    }
    const result = createCaseForMesh(meshObject.id);
    report(result);
    if (result.ok && result.createdCase) {
      setDraft(result.createdCase);
      setSelectedFaces([]);
    }
  };

  const handleSwitchCase = (caseId: string) => {
    const result = setActiveCase(caseId);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors([]);
    setWarnings([]);
    // document.simulation 变化后 effect 会把草稿同步到新激活工况。
  };

  const handleDuplicateCase = (caseId: string) => {
    const result = duplicateCase(caseId);
    report(result);
    if (result.ok && result.createdCase) {
      setDraft(result.createdCase);
    }
  };

  const handleDeleteCase = (caseId: string) => {
    const result = deleteCase(caseId);
    report(result);
    if (result.ok) {
      setDraft(getActiveCase());
    }
  };

  const handleRenameCase = (caseId: string) => {
    const result = renameCase(caseId, renameText);
    report(result);
    if (result.ok) {
      setRenamingId(null);
      if (draft?.id === caseId) {
        setDraft(getCaseById(caseId));
      }
    }
  };

  const gmshMessage = !gmsh
    ? '正在检测 Gmsh…'
    : gmsh.available
      ? `已就绪：${gmsh.version ?? 'Gmsh（版本未知）'}`
      : (gmsh.error ?? gmsh.guidance ?? '未检测到 Gmsh');

  return (
    <Modal
      title="分析前处理"
      onClose={onClose}
      width={860}
      footer={
        <button type="button" className="em-button em-button--primary" onClick={onClose}>
          关闭
        </button>
      }
    >
      <section className="em-analysis__section" data-testid="analysis-gmsh-status">
        <h3>Gmsh 网格生成器</h3>
        <p className={gmsh?.available ? 'em-analysis__ok' : 'em-analysis__hint'}>{gmshMessage}</p>
      </section>

      <section className="em-analysis__section">
        <h3>网格生成</h3>
        <div className="em-analysis__row">
          <label>
            源对象
            <select
              value={sourceId}
              disabled={busy || sources.length === 0}
              onChange={(event) => setSourceId(event.target.value)}
              data-testid="analysis-source-select"
            >
              {sources.length === 0 ? <option value="">没有可用实体</option> : null}
              {sources.map((object) => (
                <option key={object.id} value={object.id}>
                  {object.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            目标单元尺寸（mm）
            <input
              type="number"
              min="0.1"
              step="0.5"
              value={elementSize}
              disabled={busy}
              onChange={(event) => setElementSize(event.target.value)}
              data-testid="analysis-element-size"
            />
          </label>
          <label>
            gmsh.exe 路径（可选）
            <input
              type="text"
              placeholder="留空则自动检测"
              value={gmshPath}
              disabled={busy}
              onChange={(event) => setGmshPath(event.target.value)}
              data-testid="analysis-gmsh-path"
            />
          </label>
          <button
            type="button"
            className="em-button em-button--primary"
            disabled={busy || !sourceId}
            onClick={() => void handleGenerate()}
            data-testid="analysis-generate"
          >
            {busy ? '正在生成…' : meshObject ? '重新生成网格' : '生成网格'}
          </button>
        </div>
      </section>

      <section className="em-analysis__section" data-testid="analysis-mesh-summary">
        <h3>网格与质量</h3>
        {meshObject ? (
          <div className="em-analysis__metrics">
            <span>
              节点：<strong>{meshObject.mesh.nodeCount}</strong>
            </span>
            <span>
              四面体单元：<strong>{meshObject.mesh.tetCount}</strong>
            </span>
            <span>
              表面三角形：<strong>{meshObject.mesh.surfaceTriangleCount}</strong>
            </span>
            <span>
              面组：<strong>{surfaceGroups.length}</strong>
            </span>
            <span>
              翻转单元：<strong>{meshObject.mesh.quality.negativeVolumeCount}</strong>
            </span>
            <span>
              体积范围（mm³）：{displayNumber(meshObject.mesh.quality.minVolume)} ~{' '}
              {displayNumber(meshObject.mesh.quality.maxVolume)}
            </span>
            <span>
              长宽比：{displayNumber(meshObject.mesh.quality.minAspectRatio, 2)} ~{' '}
              {displayNumber(meshObject.mesh.quality.maxAspectRatio, 2)}
            </span>
            <span>生成器：{meshObject.mesh.generator}</span>
          </div>
        ) : (
          <p className="em-analysis__hint">
            尚未生成网格。网格可在三维视口中显示，也可在模型树中切换显隐。
          </p>
        )}
      </section>

      <section className="em-analysis__section" data-testid="analysis-case-list">
        <h3>分析工况</h3>
        {cases.length === 0 ? (
          <p className="em-analysis__hint">
            还没有分析工况。生成网格后点击「新建工况」，或保存当前分析设置自动创建。
          </p>
        ) : (
          <ul className="em-analysis__cases" data-testid="analysis-cases">
            {cases.map((item) => (
              <li
                key={item.id}
                className={item.id === draft?.id ? 'em-analysis__case em-analysis__case--active' : 'em-analysis__case'}
              >
                <button
                  type="button"
                  className="em-button em-analysis__case-select"
                  onClick={() => handleSwitchCase(item.id)}
                  data-testid={`analysis-case-select-${item.name}`}
                  title="切换到该工况"
                >
                  {item.name}
                  {item.id === draft?.id ? '（当前）' : ''}
                </button>
                <span className="em-analysis__case-meta">
                  网格：{meshNameOf(item.meshObjectId)} · {caseStatuses.get(item.id) ?? '未检查'}
                </span>
                {renamingId === item.id ? (
                  <>
                    <input
                      type="text"
                      value={renameText}
                      autoFocus
                      onChange={(event) => setRenameText(event.target.value)}
                      data-testid="analysis-case-rename-input"
                    />
                    <button
                      type="button"
                      className="em-button"
                      onClick={() => handleRenameCase(item.id)}
                      data-testid="analysis-case-rename-confirm"
                    >
                      确定
                    </button>
                    <button
                      type="button"
                      className="em-button"
                      onClick={() => setRenamingId(null)}
                    >
                      取消
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="em-button"
                      onClick={() => {
                        setRenamingId(item.id);
                        setRenameText(item.name);
                      }}
                      data-testid={`analysis-case-rename-${item.name}`}
                    >
                      重命名
                    </button>
                    <button
                      type="button"
                      className="em-button"
                      onClick={() => handleDuplicateCase(item.id)}
                      data-testid={`analysis-case-duplicate-${item.name}`}
                    >
                      复制
                    </button>
                    <button
                      type="button"
                      className="em-button"
                      onClick={() => handleDeleteCase(item.id)}
                      data-testid={`analysis-case-delete-${item.name}`}
                    >
                      删除
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="em-button"
          onClick={handleCreateCase}
          data-testid="analysis-create-case"
        >
          新建工况
        </button>
        <p className="em-analysis__hint">删除工况会同时删除该工况的全部求解结果。</p>
      </section>

      <section className="em-analysis__section" data-testid="analysis-case-editor">
        <h3>边界条件与载荷</h3>
        {meshObject ? (
          <>
            <div className="em-analysis__row">
              <label>
                工况名称
                <input
                  type="text"
                  value={draft?.name ?? ''}
                  disabled={!draft}
                  onChange={(event) =>
                    mutateDraft(draft ? { ...draft, name: event.target.value } : null)
                  }
                  data-testid="analysis-case-name"
                />
              </label>
            </div>
            <p className="em-analysis__hint">勾选面组（几何实体 tag），再添加约束或载荷：</p>
            <div className="em-analysis__faces">
              {surfaceGroups.length === 0 ? (
                <span className="em-analysis__hint">网格没有可用面组</span>
              ) : (
                surfaceGroups.map((group) => (
                  <label key={group.entityTag} className="em-analysis__face">
                    <input
                      type="checkbox"
                      checked={selectedFaces.includes(group.entityTag)}
                      onChange={() => toggleFace(group.entityTag)}
                    />
                    面组 {group.entityTag}（{group.triangleIndices.length} 个三角形）
                  </label>
                ))
              )}
            </div>
            <div className="em-analysis__row">
              <button
                type="button"
                className="em-button"
                onClick={handleAddSupport}
                data-testid="analysis-add-support"
              >
                添加固定约束
              </button>
              <label>
                集中力 Fx, Fy, Fz（N）
                <input
                  type="text"
                  value={forceText}
                  onChange={(event) => setForceText(event.target.value)}
                  data-testid="analysis-force-input"
                />
              </label>
              <button
                type="button"
                className="em-button"
                onClick={handleAddForce}
                data-testid="analysis-add-force"
              >
                添加集中力
              </button>
              <label>
                压力（MPa）
                <input
                  type="number"
                  min="0.000001"
                  step="0.1"
                  value={pressureText}
                  onChange={(event) => setPressureText(event.target.value)}
                  data-testid="analysis-pressure-input"
                />
              </label>
              <button
                type="button"
                className="em-button"
                onClick={handleAddPressure}
                data-testid="analysis-add-pressure"
              >
                添加压力
              </button>
            </div>

            <ul className="em-analysis__items">
              {draft?.boundaryConditions.map((condition) => (
                <li key={condition.id}>
                  <span>{describeBoundaryCondition(condition)}</span>
                  <button
                    type="button"
                    className="em-button"
                    onClick={() => handleRemoveItem(condition.id)}
                  >
                    删除
                  </button>
                </li>
              ))}
              {draft?.loads.map((load) => (
                <li key={load.id}>
                  <span>{describeLoad(load)}</span>
                  <button
                    type="button"
                    className="em-button"
                    onClick={() => handleRemoveItem(load.id)}
                  >
                    删除
                  </button>
                </li>
              ))}
              {!draft || (draft.boundaryConditions.length === 0 && draft.loads.length === 0) ? (
                <li className="em-analysis__hint">尚未定义约束与载荷</li>
              ) : null}
            </ul>

            <button
              type="button"
              className="em-button em-button--primary"
              onClick={handleSaveCase}
              data-testid="analysis-save-case"
            >
              保存分析设置
            </button>
          </>
        ) : (
          <p className="em-analysis__hint">生成网格后才能定义工况。</p>
        )}
      </section>

      <section className="em-analysis__section" data-testid="analysis-validation">
        <h3>就绪性检查</h3>
        {validation.issues.length === 0 ? (
          <p className="em-analysis__ok">工况已就绪，可以进行静力学求解。</p>
        ) : (
          <ul className="em-analysis__issues">
            {validation.issues.map((issue, index) => (
              <li
                key={`${issue.severity}-${index}`}
                className={issue.severity === 'error' ? 'em-analysis__error' : 'em-analysis__hint'}
              >
                {issue.severity === 'error' ? '错误：' : '提示：'}
                {issue.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      {errors.length > 0 ? (
        <ul className="em-analysis__issues" data-testid="analysis-errors">
          {errors.map((message, index) => (
            <li key={index} className="em-analysis__error">
              {message}
            </li>
          ))}
        </ul>
      ) : null}
      {warnings.length > 0 ? (
        <ul className="em-analysis__issues" data-testid="analysis-warnings">
          {warnings.map((message, index) => (
            <li key={index} className="em-analysis__hint">
              {message}
            </li>
          ))}
        </ul>
      ) : null}
      {log ? (
        <details className="em-analysis__log">
          <summary>查看 Gmsh 日志</summary>
          <pre>{log}</pre>
        </details>
      ) : null}
    </Modal>
  );
}
