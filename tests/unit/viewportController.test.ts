import { describe, expect, it } from 'vitest';
import { viewportController } from '../../src/modules/viewport/viewportController';

describe('视口应用服务', () => {
  it('视口未挂载时所有操作安全失败', () => {
    expect(viewportController.isReady()).toBe(false);
    expect(viewportController.resetView()).toBe(false);
    expect(viewportController.fitModel()).toBe(false);
    expect(viewportController.toggleGrid()).toEqual({ ok: false, visible: false });
    expect(viewportController.toggleAxes()).toEqual({ ok: false, visible: false });
  });
});
