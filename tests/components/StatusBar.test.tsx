import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusBar } from '../../src/components/StatusBar/StatusBar';
import { useUiStore } from '../../src/stores/uiStore';

describe('状态栏', () => {
  afterEach(() => {
    act(() => {
      useUiStore.setState({ cameraPosition: null, statusMessage: '就绪', statusTone: 'idle' });
    });
  });

  it('显示状态、单位与选中对象数量', () => {
    render(<StatusBar />);

    expect(screen.getByText('状态：就绪')).toBeInTheDocument();
    expect(screen.getByText('单位：mm')).toBeInTheDocument();
    expect(screen.getByText('选择对象：0')).toBeInTheDocument();
  });

  it('没有视口时坐标显示占位符', () => {
    render(<StatusBar />);

    expect(screen.getByTestId('status-bar-camera')).toHaveTextContent('坐标：—');
  });

  it('显示视口回填的真实相机坐标', () => {
    act(() => {
      useUiStore.setState({ cameraPosition: [180, 140, 220] });
    });
    render(<StatusBar />);

    expect(screen.getByTestId('status-bar-camera')).toHaveTextContent(
      '坐标：180.0 / 140.0 / 220.0',
    );
  });
});
