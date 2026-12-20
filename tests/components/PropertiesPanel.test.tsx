import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PropertiesPanel } from '../../src/components/PropertiesPanel/PropertiesPanel';
import { useDocumentStore } from '../../src/stores/documentStore';

describe('属性面板', () => {
  it('显示工程信息', () => {
    useDocumentStore.getState().resetDocument('DemoPart');
    render(<PropertiesPanel />);

    expect(screen.getByText('DemoPart')).toBeInTheDocument();
    expect(screen.getByText('mm')).toBeInTheDocument();
  });

  it('没有选中对象时显示明确空状态', () => {
    useDocumentStore.getState().resetDocument('DemoPart');
    useDocumentStore.getState().selectObject(null);
    render(<PropertiesPanel />);

    expect(screen.getByText(/未选中对象/)).toBeInTheDocument();
  });
});
