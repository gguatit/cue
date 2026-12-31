# Developer Tab Design

작성일: 2026-12-31
상태: 확정 (계획 리뷰 3개 반영)

## 1. 목적

기술 사용자가 Cue의 설정·요청 구성·프롬프트·프로토콜·AI 요청/응답을 직접 inspected/편집하고,
로컬에서만 진단·정리할 수 있는 **Developer 탭**을 추가한다. 기본값은 안전하게 모두 OFF이며,
개발자 모드를 명시적으로 켜야 도구가 보이고 동작한다.

## 2. 범위

### 포함

- Developer 탭과 개발자 모드 게이트, 경고 대화상자, "다시 보지 않기", 경고 복원
- 전체 설정 JSON 편집기(포맷/초기화/변경 경로 비교/확인/적용)
- 요청 관련 설정 JSON 편집기(`provider`, `answer`, `free`, `privacy` 부분집합)
- Rust가 실제 빌더로 만드는 요청 미리보기(키 마스킹, 이미지 생략, 네트워크 호출 없음)
- 프롬프트 템플릿 오버라이드 + 추가 지시문
- Custom 전용 프로토콜 오버라이드(주 프로필·대체 프로필)
- 메모리 전용 AI 원시 요청/응답 트레이스(기본 OFF, 링 버퍼, 마스킹, 용량 상한, 선택적 스크린샷)
- 런타임 진단(허용 목록 기반, 로컬 복사만)
- 유지보수 도구(기존 액션 재사용, 파괴적 작업 확인)
- 5개 언어 문자열, 문서, 테스트

### 제외

- 서버·계정·텔레메트리·자동 업로드
- API 키 조회/표시/내보내기
- 임의 HTTP 헤더·URL·요청 바디 필드 덮어쓰기
- 내장 프리셋의 공식 엔드포인트 변경 또는 프로토콜 오버라이드 적용
- 임의 셸/CLI 실행, `taskkill`/`sc`/`schtasks`, 관리자 모드 자동 UAC
- 원시 트레이스의 자동/백그라운드 디스크 저장, localStorage·프로필·설정 내보내기 포함
  - 단, 사용자가 명시적으로 클릭한 **로컬 파일 내보내기/클립보드 복사**는 허용. 단, 모든 복사·내보내기에서 스크린샷 이미지 데이터는 제거한다.

## 3. 핵심 결정

### 3.1 설정 스키마 (zustand persist version 33)

`Settings.developer` 추가. 기본값은 모두 안전:

```ts
export const PROTOCOL_OVERRIDES = ['auto', 'chat', 'anthropic', 'google', 'responses'] as const
export type ProtocolOverride = (typeof PROTOCOL_OVERRIDES)[number]

export interface DeveloperSettings {
  enabled: boolean                       // false
  showWarnings: boolean                  // true
  protocolOverride: ProtocolOverride     // 'auto'
  fallbackProtocolOverride: ProtocolOverride // 'auto'
  rawLog: {
    enabled: boolean                     // false
    includeScreenshots: boolean          // false
    maxEntries: number                   // 30, clamp 5..100
  }
  promptOverrides: {
    choice: string
    choiceHighlight: string
    text: string
    free: string
    paraphrase: string
    repair: string
  }
  extraInstruction: string               // 최대 4,000자
}
```

- 각 prompt override는 최대 32,000자, 빈/공백 문자열은 기본 프롬프트 사용.
- `mergeSettings`는 모든 필드를 타입·열거형·상한으로 재구성하고 알 수 없는 필드를 버린다. `developer: null`/문자열/배열도 안전하게 기본값 처리.
- `setDeveloper`는 최상위 필드만 얕게 병합. 중첩은 `setDeveloperRawLog`/`setDeveloperPromptOverrides`가 병합하며 maxEntries/문자열 상한을 setter에서도 적용.
- `developer.enabled=false`이면 오버라이드는 Rust로 전달하지 않는다(`buildDevOverrides` → null).
- 경고 "다시 보지 않기"는 `developer.showWarnings=false`로 저장한다.

### 3.2 설정 적용 공용화

`AppTab.tsx`의 `needsConfirm`과 `applySettings`를 `src/lib/settingsApply.ts`로 추출한다.

- `needsApplyConfirm(current, next)`는 다음 변경 시 true:
  - `provider.preset`, `baseUrl`, `model`, `answerType`, `extraJson`, `verifyModel`, `fallbackModel`
  - `provider.fallbackProfile`의 `preset`/`baseUrl`/`model`
  - `storage.history` true→false
  - `stealth.guard` 변경(양방향), `stealth.admin` 변경(양방향)
  - `stealth.contentProtection` true→false
  - `privacy.localOnly` true→false
  - `experimental.enabled && experimental.cueAir`의 effective 값 false→true
  - `developer.enabled` false→true, `developer.rawLog.enabled` false→true, `developer.rawLog.includeScreenshots` false→true
  - `developer.protocolOverride`/`fallbackProtocolOverride`/`promptOverrides`/`extraInstruction` 변경(정규화 값 비교)
- 확인 대화상자 설명은 엔드포인트·기록·보호·모델·개발자 설정 변경을 모두 안내하도록 갱신한다.
- `applySettingsPatch(next)`:
  - `useSettings.setState(next)` 후 기존 네이티브 재동기화(`setShortcut`, `setFreeShortcut`, `setMouseTrigger`, `setPanicShortcut`, `setLastShortcuts`, `setContentProtection`, `setHideFromTaskbar`, `setGuard`) 실행.
  - 트레이 메뉴 라벨 갱신은 fire-and-forget. 트레이 아이콘은 `meetingHidden`이 아닐 때만 `setTrayForMode(useAnswer.getState().mode)`로 갱신하고, 실패하면 `logError('tray')`만 하고 설정 적용 성공 여부에는 포함하지 않는다.
  - 실패 코드는 기존처럼 `useAnswer.logError`에 기록, 실패가 하나라도 있으면 `false`.
- `validateAdminUnchanged(current, next)`로 `stealth.admin` 변경을 감지한다. `applySettingsPatch`는 `setAdminMode`를 호출하지 않으므로 raw/request/reset/import/profile 경로 모두에서 admin이 다르면 확인 전에 거부하고 보호 탭 안내를 표시한다. 초기화 함수는 현재 admin 값을 보존한다.
- 설정 내보내기/프로필 가져오기도 같은 `needsApplyConfirm`을 사용한다. `settingsBackup.ts` 파싱 자체는 순수하게 유지하고 AppTab 적용 시 확인/가드를 적용.
- 원시 JSON은 `mergeSettings` 전에 plain object인지 확인한다(`null`/배열/원시값 거부).
- 비밀 유사 키 검사: 키를 소문자화하고 영숫자만 남겨 `apikey`, `authorization`, `headers`, `cookie`, `password`, `secret`, `token`과 일치하면 재귀적으로 거부(`api-key`, `x-api-key`, `accessToken`, `clientSecret` 포함). 문자열 값(`provider.extraJson`)은 검사하지 않는다.
- 전체 설정 JSON: 완전한 설정 문서로 취급. 생략된 필드는 `mergeSettings` 기본값으로 채워지되, `onboarded`가 입력에 없으면 현재 값을 보존한다. `stealth.admin` 변경은 거부.
- 요청 설정 JSON: 허용 키는 `provider`, `answer`, `free`, `privacy`뿐. 각 섹션은 **현재 설정 위에 필드 단위로 병합**한 뒤 전체 현재 설정과 합쳐 `mergeSettings`를 통과시킨다(부분 `provider`가 다른 provider 필드를 초기화하지 않음). 섹션 값이 plain object가 아니면 `'object'` 오류. `provider.extraJson`은 문자열로만 저장하며 예약 키 검증은 실제 요청/미리보기 시 `merge_extra`가 수행한다.

### 3.3 Developer 탭 UI

- `SettingsHome.tsx`에 lazy `DeveloperTab` 추가(`TABS`/`LABELS`/`DESCRIPTIONS`/`ICONS`), `TABS` export. `nav`는 `min-h-0 flex-1 overflow-y-auto`로 8개 탭이 낮은 창에서도 스크롤.
- 탭은 항상 보이고 내용만 게이트한다. OFF 상태에서는 활성화 버튼과 설명만 보인다.
- 활성화 시 경고 대화상자(기존 `ConfirmDialog`에 `children` 슬롯 추가) + "다시 보지 않기" 체크박스. `ConfirmDialog`는 기존처럼 Cancel autoFocus, Escape/backdrop 취소.
- ON 상태에서 경고 배너 또는 "경고 숨김 / 경고 복원" 스트립 표시. OFF 상태에서도 경고가 숨겨져 있으면 복원 버튼 제공.
- Developer 탭 콘텐츠는 넓게(`max-w-[1080px]`), 트레이스는 좁은 화면에서 세로 스택.
- 접근성: 코드/트레이스 영역 `select-text`, 텍스트 영역 `spellCheck=false`, `useId`/`label htmlFor`, `aria-invalid`, `aria-describedby`(힌트+오류), `aria-live="polite"`, 라인 번호 거터 `aria-hidden`.
- 프레젠테이션 뷰 export: `DeveloperGate({ developer, onChange })`, `DeveloperWarningDialog({ onCancel, onConfirm })`, `DeveloperPanels` 또는 `DeveloperTab` 컨테이너, `JsonEditorView`, `RequestPreviewView`, `TraceDetail`, `WarningCallout`. `SettingsHome`의 `TABS`도 export.
- 컨테이너는 `isTauri()`를 렌더 시점에도 확인해 Tauri IPC 없는 환경에서 "Cue 앱에서 실행하세요" 안내를 첫 렌더부터 표시하고 invoke를 호출하지 않는다.
- SSR(zustand `getInitialState`)에서는 기본 OFF 게이트만 `<DeveloperTab/>`로 검증하고, ON/숨김/대화상자/뷰 상태는 props 기반 컴포넌트로 검증한다.

### 3.4 JSON 편집기

- 새 JS 의존성 없음. `<textarea wrap="off">` + 라인 번호 거터(`aria-hidden`, 동일 폰트/행간/패딩, onScroll로 scrollTop 동기화) + `select-text`.
- `src/lib/jsonDraft.ts` 순수 함수: `checkJson(text)`, `isPlainObject`, `formatJson`, `diffJsonPaths`, `lineGutter`.
  - V8 오류의 `line X column Y`와 `position N` 모두 파싱, 위치 없는 `Unexpected end of JSON input` 허용, raw 엔진 메시지는 표시하지 않음.
  - diff는 객체 재귀, 배열은 통째로 비교, 상한 초과 시 truncated 표시.
  - `serializeSettings`, `serializeRequestSettings`, `formatJson`은 동일한 포맷터(2-space, trailing newline 없음)를 사용.
- `JsonEditor` props:
  - `validate(parsed): string | null` (로컬라이즈된 오류 또는 null)
  - `onApply(parsed): Promise<ApplyOutcome> | ApplyOutcome`
  - `ApplyOutcome = { ok: true } | { ok: false; cancelled?: boolean; error?: string }`
  - `false`/취소는 오류 없이 드래프트 유지, `error`는 표시하며 드래프트 유지, 성공 시 dirty 해제 후 부모의 정규화된 `value`(예: `serializeSettings(useSettings.getState())`)로 기준/텍스트를 맞춘다(`formatJson(parsed)`로 기준을 삼지 않음).
- 외부 `value`가 편집 중 바뀌면 더티 드래프트를 덮어쓰지 않고 **stale** 상태로 표시한다. stale 동안 Apply 비활성화, Reset(현재 기준값으로 되돌리기)만 가능. Reset은 앱 기본값이 아니라 현재 기준값으로 복원.
- 전체 설정 JSON 섹션: `serializeSettings` → 편집 → `applyRawSettingsObject` → `validateAdminUnchanged` → `needsApplyConfirm` 확인 → `applySettingsPatch`.
- 요청 설정 JSON 섹션: `serializeRequestSettings` → `applyRequestSettingsSubset` → 같은 확인/가드/적용 경로.
- `useSettingsApply` 훅이 확인 대화상자와 적용 오케스트레이션을 담당하고 `ApplyOutcome`을 반환한다.

### 3.5 프롬프트 오버라이드

Rust `PromptOverrides` (`serde(rename_all="camelCase", default)`, `Option<String>` + `extra_instruction`):

- 대상: `choice`, `choice_highlight`, `text`, `free`, `paraphrase`, `repair`.
- Rust 전처리: trim, 빈/공백은 `None`, 32,000자 초과 템플릿/4,000자 초과 extraInstruction은 오류 `config`(프론트 `mergeSettings`도 상한 적용).
- 프롬프트 = 렌더된 템플릿 + Rust 고정 footer.
  - 기본 템플릿과 고정 footer로 분리하며, 오버라이드가 없으면 기존 기본 프롬프트와 **바이트 단위 동일**.
  - `dev_prompt_defaults`가 반환하는 기본 템플릿을 그대로 오버라이드에 넣으면(extraInstruction 없음) 모든 6개 대상에서 기본 프롬프트와 바이트 단위 동일해야 한다(왕복 테스트).
  - 고정 footer:
    - choice: `SCREENSHOT_RULES` + `{"answers":["X"]}` JSON 계약/규칙
    - choice_highlight: `SCREENSHOT_RULES` + `{"answers":["X"],"box":[...]}` JSON 계약/규칙 (choice footer와 별개)
    - text/free: `SCREENSHOT_RULES` + plain-text 출력 규칙
    - paraphrase: `Reply with only the rewritten answer.` 고정 문장
    - repair: `Reply with ONLY the JSON object as instructed.` 고정 문장 (assistant 메시지의 raw 응답은 유지)
- 플레이스홀더 1회 치환(사용자 값/스크린샷 안의 중괄호 재해석 금지):
  - choice/choice_highlight: `{cx}`, `{cy}`, `{w}`, `{h}`
  - text: 위 + `{language}`, `{level}`
  - free: 위 + `{instruction}`
  - paraphrase: `{text}`
  - repair: `{raw}` (최종 user instruction 안에서만)
- 누락 보강(오버라이드 템플릿에 해당 플레이스홀더가 없을 때만 footer 앞에 자동 추가):
  - coordinates: `\n\nCursor: ({cx}, {cy}) in image {w}x{h}.`
  - language/level/instruction: 각 `\n\nLanguage: ...` / `\n\nLevel: ...` / `\n\nUser instruction: ...`
  - paraphrase: `\n\nAnswer:\n{text}`; repair: `\n\nOriginal response:\n{raw}`
  - 알 수 없는 플레이스홀더와 리터럴 JSON 중괄호는 그대로 둔다.
- `extraInstruction`은 비어 있지 않으면 choice/choice_highlight/text/free 프롬프트 끝(footer 앞 또는 뒤? **footer 뒤가 아닌 최종 프롬프트 끝**)에 `\n\nAdditional instruction:\n...`로 추가한다. 단 고정 footer가 항상 마지막에 오도록 `... + 추가 지시문 + 고정 footer` 순서로 조립한다.
- `dev_prompt_defaults() -> PromptDefaults { choice, choice_highlight, text, free, paraphrase, repair }`는 편집 가능한 기본 템플릿만 반환한다. 플레이스홀더 도움말은 프론트 상수로 제공한다.
- 프롬프트 컨텍스트는 모든 호출 경로(primary, verifier, same-provider fallback, fallback profile, text/free stream, correction, paraphrase)에 전달한다. `test_connection`은 프롬프트 오버라이드를 쓰지 않는다.

### 3.6 프로토콜 오버라이드

- 값: `auto | chat | responses | anthropic | google`. `parse_override`는 trim 후 처리, 잘못된 값은 `config`.
- `resolve_protocol(preset, protocol: Option<Api>) -> Result<Option<Api>, String>`: `Some`은 `preset == "custom"`일 때만 허용, 아니면 `config`.
- `protocol_candidates(preset, primary, protocol) -> Result<Vec<Api>, String>`는 `ai.rs` 내부에서 검증. Custom 오버라이드 시 선택 API 하나만 반환. 모든 요청 루프와 `test_connection`이 이 함수를 거친다.
- `Provider.protocol: Option<Api>`; `FallbackProfile.protocol: Option<Api>` (`resolve_fallback_profile`은 `Result<Option<...>, String>`로 built-in non-auto를 `config` 오류로 반환). verifier/same-provider fallback은 primary protocol을 따르고, fallback profile은 자기 protocol을 따른다. `capture_and_answer`는 capture 전에 protocol들을 검증한다.
- Custom 직접 네이티브 경로/헤더:
  - Chat: `{base}/chat/completions`, `Authorization: Bearer`
  - Responses: `{base}/responses`, `Authorization: Bearer`
  - Anthropic: `{base}/messages`, `x-api-key`(키 있을 때) + `anthropic-version: 2023-06-01`(빈 루프백 키여도 항상)
  - Google: `{base}/models/{enc(model)}:generateContent`, header `x-goog-api-key`(키 있을 때). 모델 세그먼트는 `%`, `/`, `?`, `#`, `:`, 공백 등 안전하게 퍼센트 인코딩하고 리터럴 `:generateContent`는 경로 구분자로 유지.
  - Google stream: 경로를 먼저 만든 뒤 `Url::query_pairs_mut()`로 `alt=sse` 추가(기존 base query 보존, `?`를 경로에 인코딩하지 않음).
  - `endpoint_for`/`endpoint_for_stream`은 `preset`/custom 여부를 받아 분기.
- 기존 OpenCode/OpenCode Go 게이트웨이 경로·헤더(`/anthropic/v1/messages`, `/google/v1beta/...`, Bearer)와 내장 Anthropic 프리셋의 Chat+x-api-key 동작은 그대로.
- `validate_base_url`, `validate_local_only`, `key_may_be_empty`, 리다이렉트 금지, `merge_extra` 예약 필드는 변경하지 않는다. `list_models`는 프로토콜 오버라이드를 무시하고 기존 `/models` 요청을 유지한다(UI에 명시).
- `test_connection`은 `protocol_override: Option<String>`을 받고 AiTab/ExamReadiness가 `buildDevOverrides`의 effective protocol을 전달한다.
- `capture_and_answer`는 `dev_overrides: Option<DevOverrides>` 단일 인자(`serde(default, rename_all="camelCase")`: `protocol_override`, `fallback_profile_protocol`, `prompt_overrides`)를 받는다. JS `captureAndAnswer`도 `devOverrides: DevOverrides | null = null` 객체 하나만 추가하고 명시적 null/'auto'를 보낸다.

### 3.7 요청 미리보기

`PreviewRequestArgs`/`RequestPreview`/`PreviewHeader`/`PromptDefaults`는 `ai.rs`에 정의하고 모두 `#[serde(rename_all="camelCase")]`, optional 필드는 `#[serde(default)]`.

```rust
pub struct PreviewRequestArgs {
  pub preset: String, pub base_url: String, pub model: String, pub extra_json: String,
  pub answer_type: String, pub mode: String, pub stream: bool, pub paraphrase: bool,
  pub highlight: bool, pub language: String, pub level: String,
  pub free_instruction: String, pub protocol_override: Option<String>,
  pub prompt_overrides: Option<PromptOverrides>, pub local_only: bool,
}
pub struct RequestPreview {
  pub api: String, pub protocol: String, pub candidates: Vec<String>,
  pub method: String, pub url: String, pub headers: Vec<PreviewHeader>,
  pub prompt: String, pub body: serde_json::Value, pub stream: bool,
  pub key_available: bool, pub notes: Vec<String>,
}
```

- Tauri command `dev_preview_request(state, input: PreviewRequestArgs) -> Result<RequestPreview, String>`; JS는 `invoke('dev_preview_request', { input })`.
- `ai::build_preview(input, key)`가 실제 검증/빌더와 같은 헬퍼 사용:
  - `validate_local_only`, `validate_base_url`, protocol 해석(`resolve_protocol`), `extra_json`은 `merge_extra`로 검증.
  - 모드 우선순위: `mode == "free"` → free 프롬프트, else `answer_type == "text"` → text 프롬프트, else choice. 유효하지 않은 mode/answer_type은 `config`.
  - 스트림 본문은 `stream && !paraphrase`일 때만 `build_stream_body`.
  - 샘플 커서/크기는 `(0, 0, 1920, 1080)` 고정, note에 "Sample cursor/size used" 표시.
  - 키는 `secrets::get_key(preset)`로 읽되 반환 구조체/직렬화 문자열에 절대 넣지 않음. `key_available = stored_key.is_some() || key_may_be_empty(preset, base_url)`. 키 없어도 미리보기 성공, note로 실제 요청 불가/루프백 키 불필요 안내.
  - 헤더는 실제 헤더 빌더로 생성하고 auth 값은 `<redacted>`로 치환. 비밀 키가 없어도 auth 헤더 이름/형태를 보여주려면 placeholder key로 헤더 빌더를 호출하되 값은 `<redacted>`; 키 없음 note. `anthropic-version` 등 비밀 아닌 헤더는 실제 값 유지.
  - URL은 민감 쿼리(`key`, `api_key`, `apikey`, `token`, `access_token`, `auth`, `password`, `secret`, `sig`, `signature`, 대소문자 무시)만 값 마스킹. `alt=sse`, `api-version` 등 비민감 쿼리는 유지.
  - 이미지 base64는 항상 `<image omitted>`로 치환. `paraphrase`면 첫 요청만 표시하고 note로 추가 요청이 있음을 알림.
- 오류 코드는 기존 `config`, `extra`, `local_only`만 사용(새 코드 없음).

### 3.8 AI 원시 트레이스

새 Rust 모듈 `src-tauri/src/trace.rs`, `AppState.ai_trace: Trace`.

- 메모리 전용, 자동/백그라운드 저장 없음, 프로세스 종료/개발자 모드 OFF/트레이스 OFF/패닉 클리어 시 비움. 사용자 클릭 로컬 파일 내보내기/복사는 허용하되 이미지 데이터 제거.
- 기본 OFF. OFF일 때 수집·할당 없음(빠른 체크).
- 상한/상수:
  - `DEFAULT_MAX_ENTRIES = 30` (5..100)
  - `MAX_BODY_BYTES = 64 * 1024`
  - `MAX_SCREENSHOT_BODY_BYTES = 2 * 1024 * 1024`
  - `MAX_SCREENSHOT_ENTRIES = 5`
  - `MAX_TOTAL_BYTES = 8 * 1024 * 1024`
  - 항목 크기 계산은 저장되는 모든 문자열(URL/헤더/본문/오류) + 상수 오버헤드 포함. 삽입 후 오래된 항목부터 제거해 총합과 스크린샷 항목 수 상한 유지. 단일 항목이 총 상한을 넘을 수 없도록 본문 상한과 함께 보장.
- generation/epoch:
  - TraceState에 generation u64; `clear()`/`set_options(false)`에서 증가.
  - `TraceAttempt`는 begin 시 generation/seq를 캡처하고 secret은 내부에만 보관(`Debug`/`Clone`/`Serialize` 금지).
  - `finish`는 lock 후 disabled거나 generation이 다르면 drop하고 삽입하지 않음. in-flight 요청이 clear/off 이후 다시 채우지 못함.
  - `set_options`에서 OFF 시 clear, `include_screenshots` OFF로 바뀌면 기존 항목의 이미지 데이터도 제거, maxEntries 축소 시 trim.
  - poison된 mutex는 `into_inner`로 복구해 Trace API는 infallible; Tauri 커맨드는 항상 `Ok(...)`.
- `TraceEntry` 스키마 (`serde(rename_all="camelCase")`):
  `seq, timestampMs, kind ("generate"|"stream"|"models"), preset, model, api, method, url (쿼리 전체 제거), requestHeaders: [{name,value}], requestBody?, requestTruncated: bool, status?, responseBody?, responseTruncated: bool, error?, durationMs, imageIncluded: bool`
- `TraceSnapshot`: `{ enabled, includeScreenshots, maxEntries, totalBytes, entries }` (entries newest first).
- 비밀/마스킹:
  - URL은 쿼리 전체 제거(trace). 헤더는 허용 목록: `content-type`, `accept`, `anthropic-version`, `user-agent`, `authorization`, `x-api-key`, `x-goog-api-key`, `x-opencode-session`, `x-opencode-session` 등 auth/session 값은 `<redacted>`. 모든 실제 요청 헤더는 공용 헤더 빌더로 생성(OpenCode Go extras와 content-type 포함).
  - secret은 비어 있지 않고 8자 이상일 때만 exact replacement 대상(`""`/짧은 값은 None 처리). 추가로 `Bearer ...`, `sk-...`, `AIza...`, `key=...`, `token=...` 패턴 마스킹.
  - 본문/오류 모두 마스킹 후 절단. 이미지 제거 OFF 시 `requestBody`와 응답에서 `data:image/...`, Anthropic `source.data`, Google `inline_data.data` 등 이미지 데이터를 `<image omitted>`로 치환하고 **제거 후** 절단. snapshot 옵션은 lock 안에서 복사, sanitize/절단은 lock 밖, 삽입 시 lock 재획득 후 enabled/generation 재확인.
  - 요청 body는 JSON 문자열로 직렬화; SSE는 parser 버퍼와 분리된 `Vec<u8>` accumulator에 상한까지 모아 lossy UTF-8 변환. `append_capped`/`sanitize_text`/`omit_images_from_json` 헬퍼 공개.
- 기록 지점:
  - `post_once`: `resp.text()` 후 `serde_json::from_str`; `.text()` 실패/파싱 실패 모두 `parse` 오류 코드 유지. 모든 반환 경로(network/timeout/parse/non-2xx/success)에서 finish.
  - `post_stream_once`: non-2xx/non-SSE 본문, SSE chunks, status, parse/empty/timeout/network 오류 모두 기록. 기존 반환/텍스트 동작 유지.
  - `post_api` 재시도는 각각 별도 항목.
  - `models::list_models`는 `trace: Option<&Trace>`를 받고 GET 요청/헤더/상태/응답/오류/비밀을 기록; commands에서 `Some(&state.ai_trace)` 전달. 테스트 헬퍼 시그니처도 갱신.
  - `Provider` 생성자 전부(`verify_provider`, `FallbackProfile::provider`, `capture_and_answer`, `test_connection`)에 trace 전달. verifier/fallback/consensus/correction/paraphrase/stream/test_connection 모두 자동 기록.
- 커맨드:
  - `dev_trace_set_options(enabled, include_screenshots, max_entries) -> Result<(), String>`
  - `dev_trace_list() -> Result<TraceSnapshot, String>`
  - `dev_trace_clear() -> Result<(), String>`
  - 오류 코드는 만들지 않고 poison 복구로 항상 Ok.
- `startup.ts`: effective `(enabled, includeScreenshots, maxEntries)`를 이전 값과 비교해 변경 시에만 `devTraceSetOptions` 호출. overlay view(`document.documentElement.dataset.view === 'overlay'`)에서는 구독 동기화 생략. `runStartup`에서 초기 동기화. 테스트 mock에 wrapper 추가.
- `panicClear`에서 `devTraceClear` 호출; `answer.test.ts`/`answerPersist.test.ts` mock에 추가.
- UI: 검색/상태 필터(All/OK/Errors), **Pause refresh** 토글(캡처 중단 아님), 새로고침, 스크린샷 포함 토글(경고; 설정 변경으로 Rust 동기화), 복사(선택 항목), 로컬 파일 내보내기(현재 목록), 비우기(확인), 상세(요청 헤더/바디, 응답, 타이밍/오류, 이미지가 포함된 경우 `data:image/`만 썸네일 허용).
  - 자동 새로고침: `isTauri()`일 때만, 3초 간격(스크린샷 포함 시 5초), paused면 중지, unmount 시 정리. `!isTauri()`에서는 "Cue 앱에서 실행하세요" 표시.
  - 복사/내보내기(`developerTrace.ts`)는 `stripTraceImages`로 모든 이미지 base64를 제거하고 snapshot/entries를 정규화. 그리고 `dev_trace_list` 반복 polling 비용을 고려해 paused/백그라운드에서 호출하지 않음.

### 3.9 런타임 진단

- 새 읽기 전용 커맨드 `runtime_diagnostics` (`serde(rename_all="camelCase")`):
  `{ overlayCreated, overlayReady, captureInFlight, preCaptureCached, contentProtection, cueAirEnabled }` (boolean만).
- 프론트는 기존 명령(`runtimeStatus`, `shortcutInstalled`, `captureProtectionStatus`, `guardEnabled`, `protectionStatus`, `defenderExclusionStatus`, `meetingSignals`, `hasApiKey`, `cueAirStatus`, `getAutostart`)을 명시적 새로고침 때만 `Promise.allSettled`로 조회한다.
- `src/lib/developerDiagnostics.ts` 허용 목록 빌더:
  - 앱 버전, UI 언어/테마/accent, Tauri 여부, userAgent, 런타임/보호/회의/업데이트 요약
  - 공급자: preset, sanitized baseUrl(host+path만, query/hash/username/password 제거, 파싱 실패 시 빈 문자열), model, answerType, flags, localOnly, `keySaved` boolean. `extraJson` 제외.
  - Cue Air: `{ enabled, lan, port }`만. `port`는 `CueAirInfo.url`에서 로컬로 `new URL(url).port` 파싱해 전달하고 url/qrSvg/error/token은 빌더에 넘기지도 않는다.
  - `lastRequest`: 답변 텍스트/보조 후보(`secondary`) 제외, 메타데이터(kind/ms/provider/model/fallback/timings/usage/error/at)만.
  - 저장소: 개수/크기/최신 capability 날짜만. capability 키(쿼리 포함 가능) 제외. history/answers/clipboard/스크린샷/키/토큰/경로/환경변수 제외.
- 복사는 사용자 클릭 시 `copyText`만 사용, 네트워크 없음.

### 3.10 유지보수

모두 기존 액션/명령 재사용, 파괴적 작업은 확인 대화상자:

- 런타임 설정 다시 적용(`applySettingsPatch(useSettings.getState())`)
- 입력 훅 재연결(`refreshInput`)
- 업데이트 임시 파일 정리(`cleanupUpdateFiles`, `formatBytes` 사용)
- 모델 capability 캐시 비우기(`clearCapabilities` 신규 헬퍼; `localStorage` 부재/예외 try-catch)
- 답변 기록/오류 로그 비우기(`clearHistory`/`clearErrors`, 확인)
- 저장 프로필 모두 삭제(`saveProfiles([])`, 확인; AppTab 로컬 profile state는 remount 전까지 stale일 수 있음을 주석/문서화)
- Developer 설정 기본값으로 초기화(확인, startup 구독이 트레이스 OFF 동기화; 직접 호출 시 중복 경쟁 피함)
- 전체 설정 기본값으로 초기화: 자체 확인 대화상자 한 번만(이후 `needsApplyConfirm`을 다시 호출하지 않음). `resetSettingsToDefaults(current)`로 `onboarded: true`, `stealth.admin` 현재 값 유지, guard/contentProtection/cueAir 초기화 의미를 확인 문구에 명시. 그 후 `applySettingsPatch(next)` 직접 호출. `stealth.admin`은 바뀌지 않으므로 가드 통과.
- 호출 금지: `set_admin_mode`, `repair_protection`, `repair_guard`, `add_defender_exclusion`, `take_repair_pending`, `install_update`, `set_cue_air(true)`, `quit_app`, `open_external`, 셸/CLI.

### 3.11 오류·문자열

- 새 Rust 오류 코드를 만들지 않고 기존 코드(`config`, `extra`, `local_only`, `no_key`, `stealth`, `guard`, `clipboard`, `update_*`)를 재사용한다. `ERRORS` 추가 없음. 예상치 못한 내부 오류도 가능한 기존 코드로 매핑.
- 새 UI 영어 문자열은 모두 `src/locales/{ja,zh-CN,ru}.ts`에 실제 번역으로 추가.
- 커버리지 테스트: `DeveloperTab`, `src/views/settings/developer/*`, `JsonEditor*`, `WarningCallout`에서 `t('...', '...')` 소스를 스캔해 영어 키를 수집하고, `SettingsHome`의 developer LABEL/DESCRIPTION/title도 명시 포함. 각 키가 ja/zh-CN/ru 딕셔너리에 **정확한 키로 존재**하고 비어 있지 않음을 확인(영어와 같은 번역 허용: `JSON`, `API` 등).

## 4. 파일 구성 (예상)

Rust:
- `src-tauri/src/trace.rs` (신규)
- `src-tauri/src/ai.rs` (protocol, prompts, preview, trace hooks)
- `src-tauri/src/models.rs` (trace hook)
- `src-tauri/src/commands.rs`, `src-tauri/src/main.rs`

Frontend:
- `src/stores/settings.ts`, `settings.test.ts`
- `src/lib/settingsApply.ts`, `developerSettings.ts`, `jsonDraft.ts`, `developerTrace.ts`, `developerDiagnostics.ts`, `developerMaintenance.ts`
- `src/lib/tauri.ts`, `startup.ts`, `modelCapabilities.ts`
- `src/components/ConfirmDialog.tsx`, `WarningCallout.tsx`, `JsonEditorView.tsx`, `JsonEditor.tsx`, `useJsonDraft.ts`
- `src/views/settings/SettingsHome.tsx`, `DeveloperTab.tsx`, `developer/*`
- `src/stores/answer.ts`, `src/views/settings/AiTab.tsx`, `ExamReadiness.tsx` (test connection protocol)
- `src/locales/{ja,zh-CN,ru}.ts`, developer i18n test
- docs: `AGENTS.md`, `README*.md` (5개), `docs/ARCHITECTURE.md`, `docs/AI_HARNESS.md`, `docs/OUT_OF_SCOPE.md`, `docs/IDEAS.md`, `docs/PROVIDER_COMPATIBILITY.md`, `docs/CHANGELOG.md`

## 5. 검증 원칙

- 각 작업은 TDD(실패 테스트 → 최소 구현 → 통과).
- 작업별 `npm run check`, 대상 `npm test`, Rust 변경 시 `cargo test --manifest-path src-tauri/Cargo.toml`.
- 최종: `npm run check`, `npm test`, `cargo test`, `npm run build`, 가능하면 `cargo check --release -j 1`, 실제 `npm run dev`에서 Developer 탭 OFF 렌더와 Tauri IPC 없는 환경의 안내 확인.
- `npm run dev`는 Tauri IPC가 없어 trace/preview/keyring/실제 요청을 검증할 수 없다. 수동 체크리스트에 실제 `npm run tauri dev`에서 개발자 모드 활성화, JSON 적용, 미리보기, 프롬프트/프로토콜, 트레이스, 진단, 유지보수를 명시.
- 각 구현 작업 후 fresh reviewer 서브에이전트가 코드·보안 불변식·테스트를 검토하고, 메인 에이전트가 결과를 다시 검토한다.
