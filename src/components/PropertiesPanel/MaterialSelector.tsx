import { useMemo } from 'react';
import { MATERIAL_CATEGORY_LABELS, type Material } from '../../core/materials';

export interface MaterialSelectorProps {
  /** 当前可用的材料列表。 */
  materials: Material[];
  /** 当前选中的材料 ID；null 表示未指定材料。 */
  materialId: string | null;
  /** 提交新的材料 ID；返回 false 表示提交失败。 */
  onChange: (materialId: string | null) => boolean;
  disabled?: boolean;
  testId?: string;
}

/**
 * 材料选择下拉框。
 *
 * 材料按类别分组，未指定材料时显示「未指定材料」选项。
 * 下拉框本身不保存状态，值始终来自工程文档。
 */
export function MaterialSelector({
  materials,
  materialId,
  onChange,
  disabled,
  testId,
}: MaterialSelectorProps) {
  const groups = useMemo(() => {
    const map = new Map<string, Material[]>();
    for (const material of materials) {
      const bucket = map.get(material.category);
      if (bucket) {
        bucket.push(material);
      } else {
        map.set(material.category, [material]);
      }
    }
    return [...map.entries()];
  }, [materials]);

  const handleChange = (value: string) => {
    onChange(value === '' ? null : value);
  };

  return (
    <div className="em-field">
      <label className="em-field__label" htmlFor={testId ? testId + '-input' : undefined}>
        材料
      </label>
      <div className="em-field__control">
        <select
          id={testId ? testId + '-input' : undefined}
          className="em-field__input em-field__input--select"
          value={materialId ?? ''}
          disabled={disabled}
          data-testid={testId}
          onChange={(event) => handleChange(event.target.value)}
        >
          <option value="">未指定材料</option>
          {groups.map(([category, items]) => (
            <optgroup key={category} label={MATERIAL_CATEGORY_LABELS[category as never]}>
              {items.map((material) => (
                <option key={material.id} value={material.id}>
                  {material.grade} · {material.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
    </div>
  );
}
