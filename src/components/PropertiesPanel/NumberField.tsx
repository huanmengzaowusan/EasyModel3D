import { useEffect, useState } from 'react';

export interface NumberFieldProps {
  /** 字段名称，用于错误提示。 */
  label: string;
  /** 当前值（来自工程文档）。 */
  value: number;
  /** 单位后缀，仅用于展示。 */
  unit?: string;
  /** 输入步进值。 */
  step?: number;
  disabled?: boolean;
  testId?: string;
  /**
   * 提交新值。
   *
   * 返回 false 表示提交失败（例如越界），调用方负责给出提示，
   * 输入框会自动回退到原值。
   */
  onCommit: (value: number) => boolean;
  /** 输入无法解析为数字时回调，用于给出错误提示。 */
  onInvalid?: (message: string) => void;
}

/** 把数值格式化为便于编辑的短文本（最多 4 位小数）。 */
export function formatNumberFieldValue(value: number): string {
  if (!Number.isFinite(value)) {
    return '0';
  }
  return String(Number.parseFloat(value.toFixed(4)));
}

/**
 * 可编辑数值输入框。
 *
 * 采用「本地文本 + 提交时校验」的方式：用户可以自由输入中间态，
 * 回车或失焦时才提交到工程文档，非法输入会被拒绝并回退。
 */
export function NumberField({
  label,
  value,
  unit,
  step = 1,
  disabled,
  testId,
  onCommit,
  onInvalid,
}: NumberFieldProps) {
  const [text, setText] = useState(() => formatNumberFieldValue(value));
  const [focused, setFocused] = useState(false);

  // 文档中的值变化时同步显示文本；用户正在编辑时不打断输入。
  useEffect(() => {
    if (!focused) {
      setText(formatNumberFieldValue(value));
    }
  }, [value, focused]);

  const commit = () => {
    const parsed = Number.parseFloat(text);
    if (!Number.isFinite(parsed)) {
      onInvalid?.(`「${label}」必须输入有效数字`);
      setText(formatNumberFieldValue(value));
      return;
    }
    if (!onCommit(parsed)) {
      setText(formatNumberFieldValue(value));
      return;
    }
    setText(formatNumberFieldValue(parsed));
  };

  return (
    <div className="em-field">
      <label className="em-field__label" htmlFor={testId ? testId + '-input' : undefined}>
        {label}
      </label>
      <div className="em-field__control">
        <input
          id={testId ? testId + '-input' : undefined}
          className="em-field__input em-mono"
          type="number"
          step={step}
          value={text}
          disabled={disabled}
          data-testid={testId}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur();
            }
            if (event.key === 'Escape') {
              setText(formatNumberFieldValue(value));
              event.currentTarget.blur();
            }
          }}
        />
        {unit ? <span className="em-field__unit">{unit}</span> : null}
      </div>
    </div>
  );
}
