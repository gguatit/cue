import { useCallback } from 'react'
import { useSettings, type Language } from './stores/settings'
import ja from './locales/ja'
import zhCN from './locales/zh-CN'
import ru from './locales/ru'

const LOCALE_DICTS: Partial<Record<Language, Record<string, string>>> = {
  ja,
  'zh-CN': zhCN,
  ru,
}

export function translate(lang: Language, en: string, ko: string, key?: string): string {
  if (lang === 'ko') return ko
  if (lang === 'en') return en
  return LOCALE_DICTS[lang]?.[key ?? en] ?? en
}

export function useT() {
  const lang = useSettings((s) => s.language)
  return useCallback((en: string, ko: string, key?: string) => translate(lang, en, ko, key), [lang])
}

export function t(en: string, ko: string, key?: string): string {
  return translate(useSettings.getState().language, en, ko, key)
}

export const ERRORS: Record<string, [string, string]> = {
  no_key: ['Enter your API key in Settings', '설정에서 API 키를 입력하세요'],
  http_401: ['API key is not valid', 'API 키가 유효하지 않습니다'],
  http_404: ['Check the model name or Base URL', '모델 또는 Base URL을 확인하세요'],
  http_400: ['The provider rejected the request. Clear the extra parameters and check the model', '공급자가 요청을 거부했습니다. 추가 파라미터를 비우고 모델을 확인하세요'],
  local_only: ['Local-only mode is on. Only loopback endpoints are allowed', '로컬 전용 모드가 켜져 있습니다. 루프백 주소만 허용됩니다'],
  http_429: ['Too many requests. Wait a moment and try again', '요청이 너무 많습니다. 잠시 후 다시 시도하세요'],
  http_5xx: ['Server error. Try again later', '서버 오류입니다. 잠시 후 다시 시도하세요'],
  free_model: ['OpenCode free models only work inside the OpenCode app. Choose another model', 'OpenCode 무료 모델은 OpenCode 앱에서만 사용할 수 있습니다. 다른 모델을 선택하세요'],
  model_disabled: ['This model is not enabled for your OpenCode plan', '이 모델은 현재 OpenCode 플랜에서 사용할 수 없습니다'],
  model_protocol: ['This model does not support the selected API protocol', '이 모델은 선택한 API 방식과 호환되지 않습니다'],
  model_unavailable: ['The provider reports this model endpoint is unavailable. Try another model', '공급자가 이 모델 엔드포인트를 사용할 수 없다고 응답했습니다. 다른 모델을 선택하세요'],
  model_session: ['OpenCode Go session header is missing. Restart Cue and try again', 'OpenCode Go 세션 헤더가 없습니다. Cue를 다시 시작한 뒤 시도하세요'],
  network: ['Cannot reach the server. Check your network', '연결할 수 없습니다. 네트워크를 확인하세요'],
  redirect: ['The endpoint redirects. Use the final URL', '주소가 리디렉션됩니다. 최종 URL을 사용하세요'],
  parse: ['Could not parse the AI response', 'AI 응답 형식을 해석하지 못했습니다'],
  vision: ['The model may not support vision. Choose a vision-capable model', '모델이 비전을 지원하지 않을 수 있습니다. 비전 지원 모델을 선택하세요'],
  empty: ['No multiple-choice answer found. Point at a question and try again', '객관식 답을 찾지 못했습니다. 문제를 가리키고 다시 시도하세요'],
  empty_text: ['No descriptive answer found. Point at a question and try again', '설명형 답을 찾지 못했습니다. 문제를 가리키고 다시 시도하세요'],
  capture: ['Could not capture the screen', '화면을 캡처할 수 없습니다'],
  busy: ['A search is already running', '이미 검색이 실행 중입니다'],
  cancelled: ['The request was cancelled', '요청이 취소되었습니다'],
  timeout: ['The request took too long. Try again', '요청 시간이 너무 길어 중단했습니다. 다시 시도하세요'],
  extra: ['Extra JSON cannot override temperature, model, messages, input, contents, or stream', '추가 JSON으로 temperature, model, messages, input, contents, stream을 덮어쓸 수 없습니다'],
  config: ['Check the extra parameters JSON', '추가 파라미터 JSON을 확인하세요'],
  keystore: ['Credential store is unavailable', '자격증명 저장소를 사용할 수 없습니다'],
  shortcut: ['Could not register the shortcut', '단축키를 등록할 수 없습니다'],
  shortcut_invalid: ['Invalid shortcut. Use A–Z, 0–9, or F1–F12 with at least one modifier, or two or more modifiers only', '올바르지 않은 단축키입니다. A~Z, 0~9, F1~F12와 보조키를 함께 쓰거나 보조키를 두 개 이상 누르세요'],
  shortcut_click_key: ['Require mouse click only works with modifier-only shortcuts', '마우스 클릭 필요는 보조키 전용 단축키에서만 켤 수 있습니다'],
  shortcut_mouse_button: ['Unsupported mouse button', '지원하지 않는 마우스 버튼입니다'],
  shortcut_conflict_panic: ['This shortcut conflicts with the panic clear shortcut', '패닉 클리어 단축키와 충돌합니다'],
  shortcut_conflict_answer: ['This shortcut conflicts with the answer shortcut', '답변 단축키와 충돌합니다'],
  shortcut_conflict_last_show: ['This shortcut conflicts with the Show last answer shortcut', '마지막 답 다시 보기 단축키와 충돌합니다'],
  shortcut_conflict_last_copy: ['This shortcut conflicts with the Copy last answer shortcut', '마지막 답 복사 단축키와 충돌합니다'],
  shortcut_last_needs_key: ['Last answer shortcuts need a key, such as Ctrl+Alt+L', '마지막 답 단축키는 Ctrl+Alt+L처럼 키가 필요합니다'],
  shortcut_last_conflict: ['Show and copy last-answer shortcuts conflict with each other', '마지막 답 보기와 복사 단축키가 서로 충돌합니다'],
  shortcut_answer_missing: ['Set the answer shortcut first', '먼저 답변 단축키를 설정하세요'],
  shortcut_free: ['Free mode needs a modifier-only answer shortcut with mouse click enabled and a different mouse button', '자유 모드는 보조키 전용 답변 단축키, 마우스 클릭 필요, 다른 마우스 버튼이 필요합니다'],
  shortcut_mouse_hook: ['Could not install the mouse hook. Another app or security software may be blocking it', '마우스 훅을 설치할 수 없습니다. 다른 앱이나 보안 프로그램이 막고 있을 수 있습니다'],
  shortcut_keyboard_hook: ['Could not install the keyboard hook. Another app or security software may be blocking it', '키보드 훅을 설치할 수 없습니다. 다른 앱이나 보안 프로그램이 막고 있을 수 있습니다'],
  shortcut_unavailable: ['Shortcut service is not ready. Restart Cue and try again', '단축키 서비스가 준비되지 않았습니다. Cue를 다시 시작한 뒤 시도하세요'],
  gesture: ['Could not register the mouse trigger', '마우스 트리거를 등록할 수 없습니다'],
  tray: ['Could not update the tray icon', '트레이 아이콘을 갱신할 수 없습니다'],
  link: ['This link is not permitted', '허용되지 않은 링크입니다'],
  air: ['Could not start Cue Air', 'Cue Air를 시작할 수 없습니다'],
  developer_file: ['Could not open or read the developer file', '개발자 파일을 열거나 읽을 수 없습니다'],
  autostart: ['Could not change the autostart setting', '자동 실행 설정을 변경할 수 없습니다'],
  guard: ['Could not change the survival guard', '생존 보호를 변경할 수 없습니다'],
  stealth: ['Could not apply the security setting', '보안 설정을 적용할 수 없습니다'],
  led: ['Could not blink the keyboard LED', '키보드 LED를 깜빡일 수 없습니다'],
  brightness: ['Could not dim the screen', '화면 밝기를 조절할 수 없습니다'],
  clipboard: ['Could not copy to the clipboard', '클립보드에 복사할 수 없습니다'],
  admin: ['Could not change administrator mode', '관리자 모드를 변경할 수 없습니다'],
  admin_copy: ['Administrator mode needs the protected copy created by Cue setup. Run the installer again', '관리자 모드에는 Cue 설치 프로그램이 만든 보호 복사본이 필요합니다. 설치 프로그램을 다시 실행하세요'],
  defender: ['Could not add the Windows Defender exclusion', 'Windows Defender 예외를 추가할 수 없습니다'],
  update_check: ['Could not check for updates', '업데이트를 확인할 수 없습니다'],
  update_install: ['Could not install the update', '업데이트를 설치할 수 없습니다'],
  update_signature: ['The update signature is not valid', '업데이트 서명이 올바르지 않습니다'],
  update_unavailable: ['No update is available', '설치할 업데이트가 없습니다'],
  update_busy: ['An update is already in progress', '이미 업데이트가 진행 중입니다'],
  update_disk: [
    'Not enough free space for the update',
    '업데이트에 필요한 저장 공간이 부족합니다',
  ],
}

export function errorPair(code: string): [string, string] {
  return ERRORS[code] ?? [code, code]
}

export function errorMessage(code: string): string {
  const e = errorPair(code)
  return translate(useSettings.getState().language, e[0], e[1])
}

export function trayMenuLabels() {
  return {
    open: t('Open…', '열기…'),
    help: t('Help', '도움말'),
    last: t('Show', '표시'),
    copy: t('Copy', '복사'),
    clear: t('Clear', '지우기'),
    quit: t('Quit', '종료'),
  }
}
