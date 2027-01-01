import { useState } from 'react'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { useT } from '../../../i18n'

export function DeveloperWarningDialog({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void
  onConfirm: (dontShowAgain: boolean) => void
}) {
  const t = useT()
  const [dontShowAgain, setDontShowAgain] = useState(false)

  return (
    <ConfirmDialog
      title={t('Enable developer mode?', '개발자 모드를 켤까요?')}
      description={t(
        'Developer mode is for technical users. You can change raw settings and requests, and it is not a security boundary. Raw traces hold sensitive request data in memory; API keys are not shown. Use at your own risk.',
        '개발자 모드는 기술 사용자를 위한 기능입니다. 원시 설정과 요청을 변경할 수 있으며 보안 경계가 아닙니다. 원시 트레이스에는 민감한 요청 데이터가 메모리에 보관되며 API 키는 표시되지 않습니다. 사용에 주의하세요.',
      )}
      confirmLabel={t('Enable', '켜기')}
      cancelLabel={t('Cancel', '취소')}
      danger
      onCancel={onCancel}
      onConfirm={() => onConfirm(dontShowAgain)}
    >
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={dontShowAgain}
          onChange={(event) => setDontShowAgain(event.target.checked)}
          className="h-3.5 w-3.5 accent-accent"
        />
        <span>{t('Don\'t show again', '다시 보지 않기')}</span>
      </label>
    </ConfirmDialog>
  )
}
