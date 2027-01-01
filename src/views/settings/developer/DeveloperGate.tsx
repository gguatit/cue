import { useState } from 'react'
import { WarningCallout } from '../../../components/WarningCallout'
import { Button, Group, GroupHeader, Toggle } from '../../../components/ui'
import { useT } from '../../../i18n'
import type { DeveloperSettings } from '../../../stores/settings'
import { DeveloperWarningDialog } from './DeveloperWarningDialog'

function HiddenWarningNotice({ onRestore }: { onRestore: () => void }) {
  const t = useT()
  return (
    <WarningCallout
      tone="info"
      title={t('Developer mode warnings are hidden', '개발자 모드 경고가 숨겨져 있습니다')}
      actions={
        <Button type="button" variant="secondary" onClick={onRestore}>
          {t('Restore warnings', '경고 복원')}
        </Button>
      }
    />
  )
}

export function DeveloperGate({
  developer,
  onChange,
}: {
  developer: DeveloperSettings
  onChange: (patch: Partial<DeveloperSettings>) => void
}) {
  const t = useT()
  const [confirmOpen, setConfirmOpen] = useState(false)

  const handleEnable = () => {
    if (developer.showWarnings) setConfirmOpen(true)
    else onChange({ enabled: true })
  }

  const handleConfirm = (dontShowAgain: boolean) => {
    setConfirmOpen(false)
    onChange({ enabled: true, ...(dontShowAgain ? { showWarnings: false } : {}) })
  }

  return (
    <div className="space-y-4">
      {developer.enabled && developer.showWarnings && (
        <WarningCallout
          tone="warning"
          title={t('Developer mode is on', '개발자 모드가 켜져 있습니다')}
          actions={
            <Button
              type="button"
              variant="secondary"
              onClick={() => onChange({ showWarnings: false })}
            >
              {t('Don\'t show again', '다시 보지 않기')}
            </Button>
          }
        >
          {t(
            'This is not a security boundary. Raw traces hold sensitive request data in memory; API keys are not shown.',
            '보안 경계가 아닙니다. 원시 트레이스에는 민감한 요청 데이터가 메모리에 보관되며 API 키는 표시되지 않습니다.',
          )}
        </WarningCallout>
      )}
      <Group>
        <GroupHeader>{t('Developer mode', '개발자 모드')}</GroupHeader>
        <div className="space-y-3 px-4 pb-4">
          <p className="text-xs leading-relaxed text-ink-3">
            {t(
              'Developer mode is for technical users. Turn it on to edit raw settings and requests, inspect previews, and capture traces. It is not a security boundary.',
              '개발자 모드는 기술 사용자를 위한 기능입니다. 켜면 원시 설정과 요청을 편집하고, 미리보기와 트레이스를 확인할 수 있습니다. 보안 경계가 아닙니다.',
            )}
          </p>
          {developer.enabled ? (
            <Toggle
              checked
              onChange={(enabled) => onChange({ enabled })}
              label={t('Developer mode', '개발자 모드')}
              hint={t(
                'Turn off to hide developer tools and stop raw trace capture.',
                '끄면 개발자 도구를 숨기고 원시 트레이스 기록을 중지합니다.',
              )}
            />
          ) : (
            <Button type="button" variant="primary" onClick={handleEnable}>
              {t('Enable developer mode', '개발자 모드 켜기')}
            </Button>
          )}
        </div>
      </Group>
      {!developer.showWarnings && (
        <HiddenWarningNotice onRestore={() => onChange({ showWarnings: true })} />
      )}
      {confirmOpen && (
        <DeveloperWarningDialog
          onCancel={() => setConfirmOpen(false)}
          onConfirm={handleConfirm}
        />
      )}
    </div>
  )
}
