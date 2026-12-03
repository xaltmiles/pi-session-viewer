import {
  Braces,
  CornerDownRight,
  Check,
  ChevronDown,
  Copy,
  FileText,
  GitCompare,
  Info,
  Layers3,
  LocateFixed,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { formatClock, formatDateTime, formatDuration } from '../../core/format'
import type { CapturedToolDefinition, SystemPromptComposition, TimelineEvent } from '../../core/types'
import { parseSystemPromptSections } from '../../core/prompt-sections'
import { getToolProvenanceLabel, resolveToolProvenance, sanitizeToolForApi } from '../../core/tool-provenance'
import { searchHitSpans } from '../session-view-controller'
import { PromptDiffView } from './PromptDiffView'
import { useI18n } from '../i18n'
import { useCopyFeedback } from '../use-copy-feedback'

interface InspectorProps {
  event: TimelineEvent | null
  previousPrompt?: string
  /** Current search query; plain-text views highlight matches once it is long enough. */
  searchQuery?: string
  mobileOpen: boolean
  compactScreen: boolean
  onClose: () => void
  onJumpToEvent: () => void
  /** Jumps the timeline to an entry this event is linked to by a context edit. */
  onJumpToEntry?: (entryId: string) => void
}

type InspectorTab = 'overview' | 'content' | 'composition' | 'diff' | 'raw'

/**
 * Jump to the other end of a context edit. The action lives here rather than on
 * the timeline row, because the row itself is a button and interactive controls
 * must not nest inside it.
 */
function ContextJumpButton({ entryId, label, disabled, onJump }: {
  entryId: string
  label: string
  disabled?: boolean
  onJump?: (entryId: string) => void
}) {
  if (!onJump) return null
  return (
    <button
      type="button"
      className="inspector-action-btn"
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={() => onJump(entryId)}
    >
      <CornerDownRight size={13} />
      <span>{label}</span>
    </button>
  )
}

function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useI18n()
  const { copy, status } = useCopyFeedback()
  const displayLabel = label ?? t.common.copy
  const feedbackLabel = status === 'success' ? t.common.copied : status === 'error' ? t.common.copyFailed : displayLabel

  return (
    <>
      <button
        type="button"
        className="inspector-action-btn"
        onClick={() => void copy(text)}
        title={feedbackLabel}
        aria-label={feedbackLabel}
      >
        {status === 'success' ? <Check size={13} className="copy-success-icon" /> : <Copy size={13} />}
        <span>{feedbackLabel}</span>
      </button>
      {status !== 'idle' && <span role="status" className="visually-hidden">{feedbackLabel}</span>}
    </>
  )
}

function ToolDefinitionsView({ tools }: { tools: CapturedToolDefinition[] }) {
  const { t } = useI18n()

  return (
    <div className="tool-definitions-view">
      {tools.map((tool, index) => {
        const apiTool = sanitizeToolForApi(tool)
        const toolJson = JSON.stringify(apiTool, null, 2)
        const toolChars = toolJson.length
        const provenance = resolveToolProvenance(tool)
        const badgeLabel = getToolProvenanceLabel(provenance, t.inspector.toolProvenance)

        return (
          <details className="prompt-block" key={tool.name}>
            <summary>
              <ChevronDown size={14} className="prompt-block-arrow" aria-hidden="true" />
              <span className="prompt-block-title">
                <span className="prompt-block-index">{index + 1}.</span>
                <code>{tool.name}</code>
                <span
                  className={`tool-source-badge tool-source-badge--${provenance.kind}`}
                  title={provenance.displayPath ?? undefined}
                >
                  {badgeLabel}
                </span>
              </span>
              <span className="prompt-block-meta">
                {t.common.chars(toolChars)}
              </span>
            </summary>
            <div className="tool-block-expanded">
              <div className="content-body-wrap event--tool-definitions">
                <pre>{toolJson}</pre>
              </div>
            </div>
          </details>
        )
      })}
    </div>
  )
}

function PromptCompositionView({ prompt, composition }: {
  prompt: string
  composition?: SystemPromptComposition
}) {
  const { localizeTitle } = useI18n()
  const sections = parseSystemPromptSections(prompt, composition)

  return (
    <div className="prompt-composition">
      {sections.items.map((item) => (
        <details className="prompt-block" key={item.id}>
          <summary>
            <ChevronDown size={14} className="prompt-block-arrow" aria-hidden="true" />
            <span className="prompt-block-title">
              <span className="prompt-block-index">{item.index}.</span>
              {localizeTitle(item.title)}
            </span>
            <span className="prompt-block-meta">
              {item.meta}
            </span>
          </summary>
          <div className="prompt-block-expanded">
            <div className="content-body-wrap event--system-prompt">
              <pre>{item.content}</pre>
            </div>
          </div>
        </details>
      ))}
    </div>
  )
}

function EventOverview({ event }: { event: TimelineEvent }) {
  const { t, localizeTitle } = useI18n()
  const totalChars = event.content?.length ?? 0
  const estimatedTokens = Math.ceil(totalChars / 4)
  const isToolDef = event.kind === 'tool-definitions'
  const model = event.model || event.systemPrompt?.model
  const callProvenance = event.toolName ? resolveToolProvenance(event.toolDefinition, event.toolName) : undefined
  const callBadgeLabel = callProvenance ? getToolProvenanceLabel(callProvenance, t.inspector.toolProvenance) : ''

  return (
    <div className="inspector-overview">
      <div className="overview-section">
        <div className="overview-section-title">{t.inspector.sections.basicInfo}</div>
        <dl className="event-facts">
          <div><dt>{t.inspector.facts.eventType}</dt><dd><span className="overview-kind-badge">{localizeTitle(event.title)}</span></dd></div>
          <div><dt>{t.inspector.facts.timestamp}</dt><dd title={event.timestamp ? formatDateTime(event.timestamp) : undefined}>{formatClock(event.timestamp)}</dd></div>
          {event.gapMs != null && <div><dt>{t.inspector.facts.relativeGap}</dt><dd>+{formatDuration(event.gapMs)}</dd></div>}
          {event.durationMs != null && <div><dt>{t.inspector.facts.duration}</dt><dd>{formatDuration(event.durationMs)}</dd></div>}
          <div><dt>{t.inspector.facts.entryId}</dt><dd className="break-value"><code>{event.entryId}</code></dd></div>
        </dl>
      </div>

      <div className="overview-section">
        <div className="overview-section-title">{t.inspector.sections.specs}</div>
        <dl className="event-facts">
          {isToolDef ? (
            <>
              <div><dt>{t.inspector.facts.mountedTools}</dt><dd>{t.inspector.facts.mountedToolsCount(event.toolDefinitions?.length ?? 0)}</dd></div>
              <div><dt>{t.inspector.facts.schemaSize}</dt><dd>{t.common.chars(totalChars)}</dd></div>
              <div><dt>{t.inspector.facts.estimatedTokens}</dt><dd>{t.common.tokens(estimatedTokens)}</dd></div>
            </>
          ) : (
            <>
              <div><dt>{t.inspector.facts.contentLength}</dt><dd>{t.common.chars(totalChars)}</dd></div>
              <div><dt>{t.inspector.facts.estimatedTokens}</dt><dd>{t.common.tokensWithRate(estimatedTokens)}</dd></div>
            </>
          )}
        </dl>
      </div>

      {(event.toolName || event.toolCallId || event.kind === 'tool-result' || model) && (
        <div className="overview-section">
          <div className="overview-section-title">{t.inspector.sections.trace}</div>
          <dl className="event-facts">
            {model && (
              <div>
                <dt>{t.inspector.facts.model}</dt>
                <dd>{model.provider ?? t.inspector.facts.unknownProvider} / {model.id ?? t.inspector.facts.unknownModel}</dd>
              </div>
            )}
            {event.toolName && (
              <div>
                <dt>{t.inspector.facts.toolName}</dt>
                <dd className="tool-name-fact">
                  <code>{event.toolName}</code>
                  {callProvenance && (
                    <span
                      className={`tool-source-badge tool-source-badge--${callProvenance.kind}`}
                      title={callProvenance.displayPath ?? undefined}
                    >
                      {callBadgeLabel}
                    </span>
                  )}
                </dd>
              </div>
            )}
            {event.toolCallId && <div><dt>{t.inspector.facts.callId}</dt><dd className="break-value"><code>{event.toolCallId}</code></dd></div>}
            {event.kind === 'tool-result' && (
              <div>
                <dt>{t.inspector.facts.executionStatus}</dt>
                <dd className={event.isError ? 'status-error' : 'status-success'}>
                  {event.isError ? t.inspector.facts.statusFailure : t.inspector.facts.statusSuccess}
                </dd>
              </div>
            )}
            {event.pairedEventId && <div><dt>{t.inspector.facts.toolPairing}</dt><dd className="status-success">{t.inspector.facts.pairedSuccess}</dd></div>}
          </dl>
        </div>
      )}

      {event.systemPrompt && !isToolDef && (
        <div className="overview-section">
          <div className="overview-section-title">{t.inspector.sections.promptSnapshot}</div>
          <dl className="event-facts">
            <div><dt>{t.inspector.facts.snapshotStatus}</dt><dd>{event.systemPrompt.recordType === 'missing' ? t.inspector.facts.recordTypeMissing : event.systemPrompt.recordType === 'snapshot' ? t.inspector.facts.recordTypeSnapshot : t.inspector.facts.recordTypeReference}</dd></div>
            {event.systemPrompt.captureStage && <div><dt>{t.inspector.facts.captureStage}</dt><dd>{event.systemPrompt.captureStage === 'agent_start' ? t.inspector.facts.stageAgentStart : t.inspector.facts.stageRequestUpdate}</dd></div>}
            {event.systemPrompt.promptLength != null && <div><dt>{t.inspector.facts.promptLength}</dt><dd>{t.common.chars(event.systemPrompt.promptLength)}</dd></div>}
            {event.systemPrompt.promptHash && <div><dt>{t.inspector.facts.contentHash}</dt><dd className="break-value"><code>{event.systemPrompt.promptHash}</code></dd></div>}
            {event.systemPrompt.sequence != null && <div><dt>{t.inspector.facts.sequence}</dt><dd>{t.inspector.facts.sequenceFormat(event.systemPrompt.sequence)}</dd></div>}
            {event.systemPrompt.capturedAt && <div><dt>{t.inspector.facts.capturedAt}</dt><dd>{formatDateTime(event.systemPrompt.capturedAt)}</dd></div>}
          </dl>
        </div>
      )}
    </div>
  )
}

/**
 * 会话文件内容不可信：markdown 先经 marked 解析，再经 DOMPurify 白名单净化后才可插入 DOM；
 * 绝不把原始 HTML 直接交给 dangerouslySetInnerHTML。同步解析（async: false）保证返回字符串。
 */
function renderMarkdownHtml(content: string): string {
  return DOMPurify.sanitize(marked.parse(content, { async: false }))
}

/**
 * Splits plain text around case-insensitive matches, wrapping each one in
 * `<mark class="sv-search-hit">`. Produces React nodes only — never HTML —
 * so this stays confined to plain-text rendering paths (no markdown / tool-code).
 * Matching goes through the controller's shared span finder, so highlight and
 * count agree structurally.
 */
function highlightPlainText(text: string, query: string | undefined): ReactNode {
  const spans = searchHitSpans(text, query)
  if (!spans) return text
  const nodes: ReactNode[] = []
  let cursor = 0
  for (const span of spans) {
    if (span.start > cursor) nodes.push(text.slice(cursor, span.start))
    nodes.push(<mark className="sv-search-hit" key={nodes.length}>{text.slice(span.start, span.end)}</mark>)
    cursor = span.end
  }
  if (cursor < text.length) nodes.push(text.slice(cursor))
  return nodes
}

function EventContentView({ event, searchQuery, renderMarkdown, onToggleRenderMarkdown, onJumpToEntry }: {
  event: TimelineEvent
  searchQuery?: string
  renderMarkdown: boolean
  onToggleRenderMarkdown: (next: boolean) => void
  onJumpToEntry?: (entryId: string) => void
}) {
  const { t } = useI18n()
  const content = event.content ?? ''
  const totalChars = content.length
  // markdown 路径不做搜索高亮：净化后的 HTML 与 <mark> 偏移混用会互相破坏，
  // 需要看命中位置时关闭渲染即可回到带高亮的纯文本。
  const markdownHtml = useMemo(
    () => (renderMarkdown && content ? renderMarkdownHtml(content) : ''),
    [renderMarkdown, content],
  )

  return (
    <div className="content-view">
      <div className="content-header-toolbar">
        <span className="content-header-tokens">
          {t.common.chars(totalChars)}
        </span>
        {event.contextEdit && (
          <ContextJumpButton
            entryId={event.contextEdit.targetEntryId}
            label={t.timeline.jumpToTarget}
            disabled={!event.contextEdit.targetOnBranch}
            onJump={onJumpToEntry}
          />
        )}
        {event.contextExclusion?.editId && (
          <ContextJumpButton
            entryId={event.contextExclusion.editId}
            label={t.timeline.jumpToRemovingEdit}
            onJump={onJumpToEntry}
          />
        )}
        <span className="content-header-actions">
          <label className="markdown-toggle">
            <input
              type="checkbox"
              checked={renderMarkdown}
              onChange={(checkboxEvent) => onToggleRenderMarkdown(checkboxEvent.target.checked)}
            />
            <span>{t.inspector.views.renderMarkdown}</span>
          </label>
          <CopyButton text={content} />
        </span>
      </div>

      <div
        className={`content-body-wrap event--${event.kind}${event.isError ? ' is-error' : ''}`}
      >
        {markdownHtml ? (
          <div className="markdown-render" dangerouslySetInnerHTML={{ __html: markdownHtml }} />
        ) : (
          <pre>{content ? highlightPlainText(content, searchQuery) : t.inspector.views.noContent}</pre>
        )}
      </div>
    </div>
  )
}

function EventRawView({ event, searchQuery }: { event: TimelineEvent; searchQuery?: string }) {
  const { t } = useI18n()
  const rawText = JSON.stringify(event.raw, null, 2)

  return (
    <div className="content-view raw-view">
      <div className="content-header-toolbar">
        <span className="content-header-tokens">
          ID: <code>{event.entryId}</code>
        </span>
        <CopyButton text={rawText} />
      </div>

      <div
        className={`content-body-wrap event--${event.kind}${event.isError ? ' is-error' : ''}`}
      >
        <pre>{rawText ? highlightPlainText(rawText, searchQuery) : t.inspector.views.noRaw}</pre>
      </div>
    </div>
  )
}

export function Inspector({ event, previousPrompt, searchQuery, mobileOpen, compactScreen, onClose, onJumpToEvent, onJumpToEntry }: InspectorProps) {
  const { t, localizeTitle } = useI18n()
  const [tab, setTab] = useState<InspectorTab>('content')
  // Inspector 级状态：切换事件后保持，无需 localStorage。
  const [renderMarkdown, setRenderMarkdown] = useState(true)
  const tabListRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setTab('content')
  }, [event?.id])

  const tools = event?.toolDefinitions ?? []
  const isSystemPrompt = event?.kind === 'system-prompt'
  const hasResolvedSystemPrompt = isSystemPrompt
    && event?.systemPrompt?.recordType !== 'missing'
    && event?.title !== 'System prompt missing'
    && event?.title !== 'System prompt unrecorded'
  const hasComposition = hasResolvedSystemPrompt || (event?.kind !== 'tool-definitions' && Boolean(event?.systemPrompt?.composition))
  const isToolDef = event?.kind === 'tool-definitions'
  const onTabKeyDown = (keyboardEvent: KeyboardEvent<HTMLDivElement>) => {
    const { key } = keyboardEvent
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(key)) return
    const tabs = Array.from(tabListRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])
    const activeIndex = tabs.indexOf(document.activeElement as HTMLButtonElement)
    if (activeIndex < 0 || tabs.length === 0) return
    keyboardEvent.preventDefault()
    const nextIndex = key === 'Home'
      ? 0
      : key === 'End'
        ? tabs.length - 1
        : (activeIndex + (key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    tabs[nextIndex].focus()
    tabs[nextIndex].click()
  }
  const tabProps = (name: InspectorTab) => ({
    id: `inspector-tab-${name}`,
    'aria-controls': 'inspector-tabpanel',
    'aria-selected': tab === name,
    tabIndex: tab === name ? 0 : -1,
  })

  return (
    <aside
      className={`inspector${mobileOpen ? ' is-mobile-open' : ''}`}
      inert={compactScreen && !mobileOpen}
      role={compactScreen && mobileOpen ? 'dialog' : undefined}
      aria-modal={compactScreen && mobileOpen ? true : undefined}
      aria-label={t.inspector.heading}
      tabIndex={-1}
    >
      <div className="inspector-heading">
        <div>
          <h2>{t.inspector.heading}</h2>
          <p>{event ? localizeTitle(event.title) : t.inspector.selectEvent}</p>
        </div>
        <div className="inspector-heading-actions">
          {event && (
            <button className="icon-button" type="button" onClick={onJumpToEvent} title={t.inspector.jumpToEvent} aria-label={t.inspector.jumpToEvent}>
              <LocateFixed size={16} />
            </button>
          )}
          <button className="icon-button inspector-close" type="button" onClick={onClose} title={t.header.closeInspector} aria-label={t.header.closeInspector}>
            <X size={18} />
          </button>
        </div>
      </div>

      {!event ? (
        <div className="inspector-empty">
          <Info size={24} />
          <p>{t.inspector.emptyHint}</p>
        </div>
      ) : (
        <>
          <div ref={tabListRef} className="inspector-tabs" role="tablist" aria-label={t.inspector.heading} onKeyDown={onTabKeyDown}>
            <button type="button" role="tab" {...tabProps('overview')} onClick={() => setTab('overview')}>
              <Info size={15} />{t.inspector.tabs.overview}
            </button>
            {hasComposition && (
              <button type="button" role="tab" {...tabProps('composition')} onClick={() => setTab('composition')}>
                <Layers3 size={15} />{t.inspector.tabs.composition}
              </button>
            )}
            <button type="button" role="tab" {...tabProps('content')} onClick={() => setTab('content')}>
              <FileText size={15} />{t.inspector.tabs.content}
            </button>
            {hasResolvedSystemPrompt && (
              <button type="button" role="tab" {...tabProps('diff')} onClick={() => setTab('diff')}>
                <GitCompare size={15} />{t.inspector.tabs.diff}
              </button>
            )}
            <button type="button" role="tab" {...tabProps('raw')} onClick={() => setTab('raw')}>
              <Braces size={15} />{t.inspector.tabs.raw}
            </button>
          </div>

          <div className="inspector-body" role="tabpanel" id="inspector-tabpanel" aria-labelledby={`inspector-tab-${tab}`} tabIndex={0}>
            {tab === 'overview' ? (
              <EventOverview event={event} />
            ) : tab === 'composition' && event ? (
              <PromptCompositionView
                key={event.id}
                prompt={event.content}
                composition={event.systemPrompt?.composition}
              />
            ) : tab === 'diff' && event ? (
              <PromptDiffView key={event.id} event={event} previousPrompt={previousPrompt} />
            ) : tab === 'raw' ? (
              <EventRawView event={event} searchQuery={searchQuery} />
            ) : isToolDef ? (
              <ToolDefinitionsView tools={tools} />
            ) : (
              <EventContentView
                event={event}
                searchQuery={searchQuery}
                renderMarkdown={renderMarkdown}
                onToggleRenderMarkdown={setRenderMarkdown}
                onJumpToEntry={onJumpToEntry}
              />
            )}
          </div>
        </>
      )}
    </aside>
  )
}
