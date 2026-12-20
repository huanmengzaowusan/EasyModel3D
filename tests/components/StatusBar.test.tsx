import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBar } from '../../src/components/StatusBar/StatusBar';

describe('状态栏', () => {
  it('显示状态、单位与选中对象数量', () => {
    render(<StatusBar />);

    expect(screen.getByText('状态：就绪')).toBeInTheDocument();
    expect(screen.getByText('单位：mm')).toBeInTheDocument();
    expect(screen.getByText('选择对象：0')).toBeInTheDocument();
  });
});
