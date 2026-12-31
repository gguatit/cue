import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Button, Group, GroupHeader, Toggle } from '../../components/ui'
import UpdateConfirmDialog from '../../components/UpdateConfirmDialog'
import { Presence } from '../../components/Presence'
import { fade } from '../../lib/motion'
import { useT, errorMessage } from '../../i18n'
import { cleanupUpdateFiles, openExternal, preflightUpdate } from '../../lib/tauri'
import { formatBytes } from '../../lib/updates'
import { useSettings } from '../../stores/settings'
import { useUpdates } from '../../stores/updates'
import HelpTab from './HelpTab'

export default function AboutTab() {
  const t = useT()
  const updatePrefs = useSettings((s) => s.updates)
  const setUpdates = useSettings((s) => s.setUpdates)
  const checking = useUpdates((s) => s.checking)
  const installing = useUpdates((s) => s.installing)
  const available = useUpdates((s) => s.available)
  const progress = useUpdates((s) => s.progress)
  const updateError = useUpdates((s) => s.error)
  const checked = useUpdates((s) => s.checked)
  const check = useUpdates((s) => s.check)
  const install = useUpdates((s) => s.install)
  const [confirming, setConfirming] = useState(false)
  const [preflightBusy, setPreflightBusy] = useState(false)
  const [preflightMessage, setPreflightMessage] = useState('')
  const [cleaning, setCleaning] = useState(false)
  const [cleanupResult, setCleanupResult] = useState<{ removed: number; bytes: number } | null>(
    null,
  )
  const [cleanupError, setCleanupError] = useState('')

  const startInstall = async () => {
    setPreflightMessage('')
    setPreflightBusy(true)
    try {
      const pre = await preflightUpdate()
      if (!pre.available) {
        setPreflightMessage(
          t('No update is available now. Check again.', '지금은 설치할 업데이트가 없습니다. 다시 확인하세요.'),
        )
        return
      }
      if (!pre.enough) {
        setPreflightMessage(
          t(
            'Not enough free space: {free} free, {required} needed.',
            '공간이 부족합니다: {free} 남음, {required} 필요.',
          )
            .replace('{free}', formatBytes(pre.freeBytes ?? 0))
            .replace('{required}', formatBytes(pre.requiredBytes)),
        )
        return
      }
      setConfirming(true)
    } catch {
      // The installer checks again; a failed preflight must not block it.
      setConfirming(true)
    } finally {
      setPreflightBusy(false)
    }
  }

  const cleanUpdateFiles = async () => {
    setCleaning(true)
    setCleanupError('')
    try {
      setCleanupResult(await cleanupUpdateFiles())
    } catch {
      setCleanupResult(null)
      setCleanupError(
        t(
          'Could not delete downloaded update files.',
          '다운로드한 업데이트 파일을 삭제하지 못했습니다.',
        ),
      )
    } finally {
      setCleaning(false)
    }
  }

  return (
    <div className="space-y-4 text-sm">
      <Group className="space-y-2 p-4">
        <p className="font-medium text-ink">Cue v{__APP_VERSION__}</p>
        <p className="text-ink-2">
          {t('Made by kalpha', '만든 사람: kalpha')}
        </p>
        <p className="text-ink-3">PolyForm Noncommercial 1.0.0</p>
        <Button
          className="mt-1"
          onClick={() => void openExternal('https://github.com/gguatit/cue').catch(() => {})}
        >
          GitHub
        </Button>
        <p className="pt-1 text-xs text-ink-3">
          {t(
            'No account, subscription or telemetry. Your API key is stored in Windows Credential Manager, and screenshots are sent only to the AI provider you configure.',
            '계정·구독·텔레메트리가 없습니다. API 키는 Windows 자격증명 관리자에 저장되며, 화면은 사용자가 설정한 AI 공급자에게만 전송됩니다.',
          )}
        </p>
        <p className="text-xs text-ink-3">
          {t(
            'Built with Tauri, React and Rust open-source libraries.',
            'Tauri, React 및 Rust 오픈소스 라이브러리로 만들었습니다.',
          )}
        </p>
        <p className="rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-warning">
          {t(
            'Use Cue only where it is allowed. You are responsible for complying with exam and institutional rules; misuse can void results and lead to disciplinary action.',
            'Cue는 허용된 곳에서만 사용하세요. 시험·기관 규정 준수 책임은 사용자에게 있으며, 위반 시 결과 무효·징계 등의 제재를 받을 수 있습니다.',
          )}
        </p>
        <p className="pt-1 text-xs text-ink-3">
          {t(
            'The overlay and flash tests need one real capture first. Press the shortcut once, then test.',
            '오버레이와 플래시 테스트는 실제 캡처가 한 번 필요합니다. 단축키를 한 번 누른 뒤 테스트하세요.',
          )}
        </p>
      </Group>
      <Group className="space-y-3 p-4">
        <GroupHeader className="px-0 pb-2 pt-0">{t('Updates', '업데이트')}</GroupHeader>
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium text-ink">Cue v{__APP_VERSION__}</p>
          <Button disabled={checking || installing} onClick={() => void check(false)}>
            {checking
              ? t('Checking…', '확인 중…')
              : t('Check for updates', '업데이트 확인')}
          </Button>
        </div>
        {available && (
          <div className="rounded-lg border border-accent/30 bg-accent/5 p-3">
            <p className="font-medium text-ink">
              {t('v{version} is available', 'v{version} 사용 가능').replace('{version}', available.version)}
            </p>
            {available.notes && (
              <p className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-xs text-ink-2">
                {available.notes}
              </p>
            )}
            <p className="mt-2 text-xs text-ink-3">
              {t(
                'The app closes while the signed installer runs. Windows may ask for administrator permission.',
                '서명된 설치 프로그램이 실행되는 동안 앱이 종료됩니다. Windows가 관리자 권한을 요청할 수 있습니다.',
              )}
            </p>
            <Button
              className="mt-2"
              variant="primary"
              disabled={installing || preflightBusy}
              onClick={() => void startInstall()}
            >
              {installing
                ? t('Installing…', '설치 중…')
                : preflightBusy
                  ? t('Checking space…', '공간 확인 중…')
                  : t('Install update', '업데이트 설치')}
            </Button>
            <Presence show={Boolean(preflightMessage)} className="mt-2 text-xs text-warning">
              {preflightMessage}
            </Presence>
            {installing && (
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <motion.div
                    className="h-full w-full origin-left rounded-full bg-accent"
                    initial={false}
                    animate={{ scaleX: (progress ?? 0) / 100 }}
                    transition={fade}
                  />
                </div>
                <p className="mt-1 text-xs text-ink-3">
                  {progress === null
                    ? t('Downloading…', '다운로드 중…')
                    : t('{progress}% downloaded', '{progress}% 다운로드됨').replace('{progress}', String(progress))}
                </p>
              </div>
            )}
          </div>
        )}
        {checked && !available && !checking && !updateError && (
          <p className="text-xs text-ink-3">
            {t('You are on the latest version.', '최신 버전입니다.')}
          </p>
        )}
        <Presence show={Boolean(updateError)} className="text-xs text-warning">
          {updateError ? errorMessage(updateError) : ''}
        </Presence>
        <Toggle
          checked={updatePrefs.autoCheck}
          onChange={(autoCheck) => setUpdates({ autoCheck })}
          label={t('Check for updates automatically', '자동으로 업데이트 확인')}
          hint={t(
            'Checks GitHub Releases at most once a day. No account or telemetry.',
            '하루에 한 번 GitHub Releases를 확인합니다. 계정·텔레메트리는 없습니다.',
          )}
        />
        <div className="flex items-center justify-between gap-3 border-t border-separator pt-3">
          <div>
            <p className="text-xs text-ink-2">
              {t('Downloaded update files', '다운로드한 업데이트 파일')}
            </p>
            <p className="mt-0.5 text-xs text-ink-3">
              {t(
                'Deletes old installers left in the Windows temp folder.',
                'Windows 임시 폴더에 남은 이전 설치 파일을 삭제합니다.',
              )}
            </p>
          </div>
          <Button disabled={cleaning || installing} onClick={() => void cleanUpdateFiles()}>
            {cleaning ? t('Deleting…', '삭제 중…') : t('Delete now', '즉시 삭제')}
          </Button>
        </div>
        <Presence show={Boolean(cleanupResult)} className="text-xs text-ink-2">
          {cleanupResult
            ? cleanupResult.removed > 0
              ? t(
                  'Deleted {count} file(s) ({bytes}).',
                  '{count}개 파일({bytes})을 삭제했습니다.',
                )
                  .replace('{count}', String(cleanupResult.removed))
                  .replace('{bytes}', formatBytes(cleanupResult.bytes))
              : t('No downloaded update files to delete.', '삭제할 업데이트 파일이 없습니다.')
            : ''}
        </Presence>
        <Presence show={Boolean(cleanupError)} className="text-xs text-warning">
          {cleanupError}
        </Presence>
        <p className="text-xs text-ink-3">
          {t(
            'Updates are signed. Cue will not run an installer whose signature does not match.',
            '업데이트는 서명으로 검증됩니다. 서명이 맞지 않는 설치 프로그램은 실행하지 않습니다.',
          )}
        </p>
      </Group>
      <HelpTab />
      <AnimatePresence>
        {confirming && available && (
          <UpdateConfirmDialog
            version={available.version}
            busy={installing}
            onCancel={() => setConfirming(false)}
            onConfirm={() => {
              setConfirming(false)
              void install()
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
