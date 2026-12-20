/**
 * 窗口关闭确认。
 *
 * 渲染进程可能在工程仍有未保存修改时触发关闭，
 * 因此主进程不能直接关闭窗口，而是请渲染进程确认后再放行。
 */

import { type BrowserWindow } from 'electron';
import { IPC_CHANNELS } from './channels';

/** 是否已经通过确认，可以真正关闭窗口。 */
let closeConfirmed = false;

/** 当前窗口是否可以真正关闭。 */
export function isCloseConfirmed(): boolean {
  return closeConfirmed;
}

/** 请求渲染进程处理关闭前的未保存更改确认。 */
export function requestCloseConfirmation(getWindow: () => BrowserWindow | null): void {
  const win = getWindow();
  if (!win || win.isDestroyed()) {
    return;
  }
  win.webContents.send(IPC_CHANNELS.appRequestClose);
}

/** 渲染进程确认可以关闭后调用，真正关闭窗口。 */
export function confirmClose(getWindow: () => BrowserWindow | null): void {
  closeConfirmed = true;
  getWindow()?.close();
}
