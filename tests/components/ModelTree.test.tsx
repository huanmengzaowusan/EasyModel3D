import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ModelTree } from '../../src/components/ModelTree/ModelTree';
import { useDocumentStore } from '../../src/stores/documentStore';

describe('模型树', () => {
  it('显示工程根节点与四个分类节点', () => {
    useDocumentStore.getState().resetDocument('DemoPart');
    render(<ModelTree />);

    expect(screen.getByText('DemoPart')).toBeInTheDocument();
    for (const label of ['实体', '草图', '特征', '网格']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('没有模型对象时给出明确提示而不是假数据', () => {
    useDocumentStore.getState().resetDocument('DemoPart');
    render(<ModelTree />);

    expect(screen.getByText(/当前工程还没有模型对象/)).toBeInTheDocument();
  });
});
