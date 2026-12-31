import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import ConfirmDialog from './ConfirmDialog'

describe('ConfirmDialog', () => {
  it('renders an accessible confirmation dialog', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        title="저장된 API 키를 삭제할까요?"
        description="삭제하면 다시 입력해야 합니다."
        confirmLabel="삭제"
        danger
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('저장된 API 키를 삭제할까요?')
    expect(html).toContain('삭제하면 다시 입력해야 합니다.')
    expect(html).toContain('취소')
    expect(html).toContain('삭제')
  })

  it('renders children between the description and actions', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        title="개발자 모드를 켤까요?"
        description="경고를 읽어 주세요."
        confirmLabel="켜기"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      >
        <label>
          <input type="checkbox" /> 다시 보지 않기
        </label>
      </ConfirmDialog>,
    )

    const description = html.indexOf('경고를 읽어 주세요.')
    const children = html.indexOf('다시 보지 않기')
    const cancel = html.indexOf('취소')
    expect(description).toBeGreaterThanOrEqual(0)
    expect(children).toBeGreaterThan(description)
    expect(cancel).toBeGreaterThan(children)
    expect(html).toContain('type="checkbox"')
  })

  it('does not render a children wrapper when no children are passed', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        title="제목"
        description="설명"
        confirmLabel="확인"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )
    expect(html).toContain('role="dialog"')
    expect(html).not.toContain('다시 보지 않기')
  })
})
