/**
 * 工程文件读取的体积防护（主进程侧，1.0.1 安全加固）。
 *
 * 独立为纯函数模块（不依赖 Electron），便于单元测试。
 * 渲染进程把工程文件文本传回主进程后再整体解析：
 * 没有体积上限时，异常或恶意的超大文件会把主进程 / 渲染进程内存拖垮，
 * 因此在读取前先用 stat 结果判断体积，超限直接拒绝并给出明确中文错误。
 */

/** 工程文件体积上限（字节）：256 MB。 */
export const MAX_PROJECT_FILE_BYTES = 256 * 1024 * 1024;

/** 上限的 MB 展示值（用于错误信息）。 */
const MAX_PROJECT_FILE_MB = Math.round(MAX_PROJECT_FILE_BYTES / (1024 * 1024));

/**
 * 判断给定文件体积是否超过工程文件上限。
 *
 * 非有限数值（NaN / Infinity）一律视为超限，拒绝读取。
 */
export function isProjectFileTooLarge(sizeBytes: number): boolean {
  return !Number.isFinite(sizeBytes) || sizeBytes > MAX_PROJECT_FILE_BYTES;
}

/** 体积超限时的用户可读错误信息。 */
export function projectFileTooLargeError(sizeBytes: number): string {
  const actualMb =
    Number.isFinite(sizeBytes) && sizeBytes >= 0
      ? Math.round(sizeBytes / (1024 * 1024))
      : '未知';
  return `工程文件体积超过上限（实际约 ${actualMb} MB，上限 ${MAX_PROJECT_FILE_MB} MB），已拒绝读取。请确认文件是否损坏或被篡改`;
}
