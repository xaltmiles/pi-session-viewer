import { expect, test } from '@playwright/test'

test('keeps the workspace inside the viewport around the three-column breakpoint', async ({ page }) => {
  await page.goto('/#token=dev-token')
  await expect(page.locator('.event-row').first()).toBeVisible()
  // 全新 localStorage 默认折叠侧栏：先展开，恢复三栏断点场景。
  await page.locator('.sidebar-toggle-button').click()
  await expect(page.locator('.sidebar-layer')).toBeVisible()

  for (const width of [1180, 1025, 1024, 1000, 981, 980]) {
    await page.setViewportSize({ width, height: 850 })
    const geometry = await page.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
      inspectorPosition: getComputedStyle(document.querySelector('.inspector')!).position,
    }))
    expect(geometry.content, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(geometry.viewport)
    expect(geometry.inspectorPosition).toBe(width <= 1024 ? 'fixed' : 'static')
  }
})

test('makes every inspector tab usable on small screens and supports arrow-key navigation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/#token=dev-token')
  // Composition/Diff 仅存在于 system-prompt 事件；最新在上下首行不再是它，需显式选中。
  await page.locator('.event-row.event--system-prompt').first().click()

  for (const name of ['Overview', 'Composition', 'Content', 'Diff', 'Raw']) {
    const tab = page.getByRole('tab', { name, exact: true })
    await expect(tab).toBeVisible()
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
    await expect(tab).toHaveAttribute('aria-controls', 'inspector-tabpanel')
    await expect(page.locator('#inspector-tabpanel')).toHaveAttribute('aria-labelledby', await tab.getAttribute('id') ?? '')
  }

  await page.getByRole('tab', { name: 'Content' }).click()
  await page.getByRole('tab', { name: 'Content' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Diff' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('End')
  await expect(page.getByRole('tab', { name: 'Raw' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Home')
  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
})

test('shows event metadata, the full mobile session title, and Diff actions without clipping', async ({ page }) => {
  await page.goto('/#token=dev-token')
  await expect(page.locator('.event-row').first()).toBeVisible()

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.locator('.mobile-session-heading')).toContainText('工具配对演示')
    const clippedMetadata = await page.locator('.event-char-count, .event-context-mark').evaluateAll((elements) =>
      elements.filter((element) => {
        const rect = element.getBoundingClientRect()
        return rect.width > 0 && (rect.left < 0 || rect.right > innerWidth + 1)
      }).map((element) => element.textContent),
    )
    expect(clippedMetadata, `clipped event metadata at ${width}px`).toEqual([])

    // 同上：Diff 标签只挂在 system-prompt 事件上。
    await page.locator('.event-row.event--system-prompt').first().click()
    await page.getByRole('tab', { name: 'Diff' }).click()
    const toolbarBounds = await page.locator('.diff-view .content-header-toolbar').evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
    }))
    expect(toolbarBounds.scroll).toBeLessThanOrEqual(toolbarBounds.client)
    await expect(page.getByRole('button', { name: 'Copy Diff' })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Baseline' })).toBeVisible()
    await page.getByRole('button', { name: 'Close details' }).click()
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  // 同上：Diff 标签只挂在 system-prompt 事件上。
  await page.locator('.event-row.event--system-prompt').first().click()
  await page.getByRole('tab', { name: 'Diff' }).click()
  const desktopToolbar = page.locator('.diff-view .content-header-toolbar')
  expect(await desktopToolbar.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await desktopToolbar.evaluate((element) => element.clientWidth),
  )
})

test('preserves the last session and provides a dismissible error when JSONL import fails', async ({ page }) => {
  await page.goto('/#token=dev-token')
  await expect(page.locator('.event-row').first()).toBeVisible()
  const originalTitle = await page.locator('.header-session strong').first().innerText()

  await page.locator('input[type="file"]').setInputFiles({
    name: 'invalid.jsonl',
    mimeType: 'application/json',
    buffer: Buffer.from('not a Pi session'),
  })

  const error = page.locator('.main-stage .action-error-strip[role="alert"]')
  await expect(error).toContainText('This file does not contain a Pi Session header')
  await expect(page.locator('.header-session strong').first()).toHaveText(originalTitle)
  await expect(page.locator('.event-row').first()).toBeVisible()
  await expect(page.locator('.inspector')).toContainText('Model Switch')
  await error.getByRole('button', { name: 'Dismiss' }).click()
  await expect(error).toHaveCount(0)
})

test('keeps filtering controls discoverable and shows a copy error when clipboard access is denied', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('Clipboard access denied') } },
    })
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false })
  })
  await page.goto('/#token=dev-token')
  await expect(page.locator('.event-row').first()).toBeVisible()
  // 全新 localStorage 默认折叠侧栏：展开后范围切换标签才可访问。
  await page.locator('.sidebar-toggle-button').click()
  await expect(page.locator('.sidebar-layer')).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Current Project (1)' })).toHaveText('Current (1)')
  await expect(page.getByRole('button', { name: 'Select All' })).toBeVisible()
  // 事件类型芯片折行展示：不出现横向滚动，也没有滚动箭头按钮。
  const filter = page.locator('.filter-options')
  expect(await filter.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await filter.evaluate((element) => element.clientWidth + 1),
  )
  await expect(filter).toHaveCSS('flex-wrap', 'wrap')
  await expect(page.locator('.filter-scroll-step')).toHaveCount(0)

  await page.locator('.header-session .header-path-copy').click()
  await expect(page.locator('.copy-status-toast')).toHaveText('Copy failed')
  // 同上：Diff 标签只挂在 system-prompt 事件上。
  await page.locator('.event-row.event--system-prompt').first().click()
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy failed' })).toBeVisible()
  await page.getByRole('tab', { name: 'Diff' }).click()
  await page.getByRole('button', { name: 'Copy Diff' }).click()
  await expect(page.getByRole('button', { name: /Copy failed/ })).toBeVisible()
})


test('wraps import errors and keeps the branch label legible on 320px screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/#token=dev-token')
  await expect(page.locator('.event-row').first()).toBeVisible()
  const branch = page.locator('#branch-select')
  expect(await branch.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(140)
  await expect(page.locator('.event-time').first()).toHaveCSS('font-size', '11px')

  await page.locator('input[type="file"]').setInputFiles({
    name: 'invalid.jsonl', mimeType: 'application/json', buffer: Buffer.from('not a Pi session'),
  })
  const error = page.locator('.action-error-strip')
  await expect(error).toContainText('This file does not contain a Pi Session header')
  const measurements = await error.locator('span').evaluate((element) => ({
    contentWidth: element.scrollWidth, visibleWidth: element.clientWidth, whiteSpace: getComputedStyle(element).whiteSpace,
  }))
  expect(measurements.whiteSpace).not.toBe('nowrap')
  expect(measurements.contentWidth).toBeLessThanOrEqual(measurements.visibleWidth + 1)
  const closeButton = error.getByRole('button', { name: 'Dismiss' })
  expect(await closeButton.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(32)
  await closeButton.click()
  await expect(error).toHaveCount(0)
})


test('shows a direct offline JSONL entry point when the panel token is missing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const apiCalls: string[] = []
  page.on('request', (request) => { if (request.url().includes('/api/')) apiCalls.push(request.url()) })
  await page.goto('/')
  await expect(page.locator('.load-state h1')).toHaveText('Panel access token required')
  await expect(page.locator('.load-state-actions')).toContainText('offline')
  await page.locator('input[type="file"]').setInputFiles({
    name: 'invalid.jsonl', mimeType: 'application/json', buffer: Buffer.from('invalid'),
  })
  await expect(page.locator('.load-state h1')).toHaveText('Failed to open session')
  await expect(page.locator('.load-state')).toContainText('This file does not contain a Pi Session header')
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('.load-state-actions').getByRole('button', { name: 'Open JSONL' }).click(),
  ])
  await chooser.setFiles('tests/fixtures/sessions/demo/demo.jsonl')
  await expect(page.locator('.event-row').first()).toBeVisible()
  await expect(page.locator('.load-state')).toHaveCount(0)
  expect(apiCalls).toEqual([])
})

test('collapses and expands the sessions sidebar with a persisted flag on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#token=dev-token')
  await expect(page.locator('.event-row').first()).toBeVisible()
  const toggle = page.locator('.sidebar-toggle-button')

  // 全新 localStorage：默认折叠，侧栏与分隔条不渲染，网格只剩 timeline | divider | inspector 三轨。
  await expect(page.locator('.sidebar-layer')).toHaveCount(0)
  await expect(page.locator('.pane-divider--sidebar')).toHaveCount(0)
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  const collapsedTracks = await page.locator('.workspace').evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(' ').length)
  expect(collapsedTracks).toBe(3)

  // 展开：侧栏回到默认宽度，分隔条与三栏恢复。
  await toggle.click()
  await expect(page.locator('.sidebar-layer')).toBeVisible()
  await expect(page.locator('.pane-divider--sidebar')).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  const expandedWidths = await page.locator('.workspace').evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(' ').map((value) => Number.parseFloat(value)))
  expect(expandedWidths).toHaveLength(5)
  expect(expandedWidths[0]).toBe(240)

  // 折叠标记与宽度一样持久化：重载后仍保持展开。
  await page.reload()
  await expect(page.locator('.sidebar-layer')).toBeVisible()

  // 再次折叠：时间轴与详情面板均分剩余宽度。
  await page.locator('.sidebar-toggle-button').click()
  await expect(page.locator('.sidebar-layer')).toHaveCount(0)
  const split = await page.locator('.workspace').evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(' ').map((value) => Number.parseFloat(value)))
  expect(Math.abs(split[0] - split[2])).toBeLessThanOrEqual(1)

  // 紧凑屏不受折叠标记影响：会话列表仍走抽屉。
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Open session list', exact: true }).click()
  await expect(page.locator('.sidebar-layer')).toHaveClass(/is-open/)
})

test('uses a clear stats hierarchy, quieter metadata, and singular catalog copy', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#token=dev-token')
  await expect(page.locator('.event-row').first()).toBeVisible()
  // 全新 localStorage 默认折叠侧栏：展开后标题统计才可见。
  await page.locator('.sidebar-toggle-button').click()
  await expect(page.locator('.sidebar-layer')).toBeVisible()
  await expect(page.locator('.sidebar-heading p')).toHaveText('1 record · 1 total')
  await expect(page.locator('.session-summary > div').first().locator('strong')).toHaveCSS('font-size', '18px')
  await expect(page.locator('.session-summary > div').last().locator('strong')).toHaveCSS('font-size', '13px')
  await expect(page.locator('.event-char-count').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.setViewportSize({ width: 320, height: 740 })
  const metrics = await page.evaluate(() => ({ viewport: innerWidth, pageWidth: document.documentElement.scrollWidth }))
  expect(metrics.pageWidth).toBeLessThanOrEqual(metrics.viewport)
})
