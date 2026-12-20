/**
 * 视口相关的核心类型。
 *
 * 放在核心层而不是渲染引擎层：界面状态（uiStore）与引擎都要使用该类型，
 * 避免状态层反向依赖计算引擎层。
 */

/**
 * 变换工具模式。
 *
 * off 表示不显示变换手柄，此时视口只提供拾取与选择；
 * translate / rotate / scale 对应移动、旋转与缩放手柄。
 */
export type TransformMode = 'off' | 'translate' | 'rotate' | 'scale';
