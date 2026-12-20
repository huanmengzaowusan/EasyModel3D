/**
 * 几何内核状态订阅（React Hook）。
 *
 * 内核采用懒加载：状态栏与属性面板需要实时显示
 * 「未加载 / 加载中 / 就绪 / 失败」，因此统一从这里订阅，
 * 组件不直接接触内核适配器。
 */

import { useEffect, useState } from 'react';
import { kernelService } from '../../modules/cad/kernelService';
import type { KernelError, KernelStatus } from '../../engines/kernel/types';

/** 内核状态快照。 */
export interface KernelStatusState {
  status: KernelStatus;
  error: KernelError | null;
}

/** 订阅几何内核状态。 */
export function useKernelStatus(): KernelStatusState {
  const [state, setState] = useState<KernelStatusState>(() => ({
    status: kernelService.getStatus(),
    error: kernelService.getError(),
  }));

  useEffect(() => {
    return kernelService.subscribe((status, error) => {
      setState({ status, error });
    });
  }, []);

  return state;
}
