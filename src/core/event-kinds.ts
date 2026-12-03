import type { EventKind } from './types'

export const allEventKinds: EventKind[] = [
  'system-prompt',
  'tool-definitions',
  'user',
  'assistant',
  'thinking',
  'tool-call',
  'tool-result',
  'system',
]

/**
 * 全新打开查看器时默认勾选的事件类型：仅对话主干（系统提示词、用户、Assistant）。
 * Thinking、工具定义、工具调用/结果与系统簿记默认隐藏，需要时手动勾选，或经
 * 跳转（`ensure-event-kind`）自动开启。
 */
export const defaultEventKinds: EventKind[] = allEventKinds.filter(
  (kind) => kind === 'system-prompt' || kind === 'user' || kind === 'assistant',
)
