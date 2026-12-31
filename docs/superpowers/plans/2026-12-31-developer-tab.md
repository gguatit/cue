# Developer Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기본 OFF인 개발자 모드 뒤에 전체 설정/요청 JSON 편집, 요청 미리보기, 프롬프트·프로토콜 오버라이드, 마스킹된 메모리 전용 AI 원시 트레이스, 런타임 진단, 안전한 유지보수 도구를 갖춘 Developer 탭을 추가한다.

**Architecture:** 설정은 zustand persist v33 `developer` 슬라이스로 저장하고 모든 적용은 `src/lib/settingsApply.ts`의 공용 확인·적용 경로를 쓴다. Rust `ai.rs`는 `Provider`에 프로토콜·프롬프트·트레이스 컨텍스트를 실어 실제 요청과 같은 빌더로 요청/미리보기를 만들고, `trace.rs`가 generation으로 보호되는 메모리 링 버퍼에 마스킹된 원시 요청/응답을 기록한다. Developer 탭은 props 기반 프레젠테이션 뷰로 나눠 node SSR에서 테스트한다.

**Tech Stack:** React 19, TypeScript, Tailwind v4, zustand persist, Vitest(node, renderToStaticMarkup), Tauri v2, Rust stable, serde, 기존 reqwest/tiny_http. 새 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-31-developer-tab-design.md`

## Global Constraints

- 새 JavaScript/Rust 의존성 추가 금지.
- 사용자 노출 문자열은 전부 `t('English', '한국어')` / `useT()`, 새 영어 키는 `src/locales/{ja,zh-CN,ru}.ts`에 실제 번역으로 추가.
- Rust 보안 불변식 유지: `validate_base_url`, `validate_local_only`, `key_may_be_empty`, `is_local_endpoint`, `preset_base_url`, 리다이렉트 금지, `merge_extra` 예약 키, API 키는 keyring에만, 로그/설정/내보내기/트레이스에 키 없음, 텔레메트리 없음.
- 개발자 모드는 보안 경계가 아니다. Rust 검증은 토글과 무관하게 항상 동작.
- `cargo fmt` 금지. 전체 파일 재포맷 금지.
- Vitest는 `environment: node`; jsdom/@testing-library 추가 금지. 컴포넌트는 SSR + props 기반 뷰/순수 헬퍼로 테스트.
- Zustand SSR(`getInitialState`)에서는 `useSettings.setState`가 `renderToStaticMarkup`에 반영되지 않는다. 기본 상태는 `<DeveloperTab/>` SSR, 비기본 상태는 props 기반 뷰/순수 헬퍼로만 테스트. `useT()`도 SSR에서는 초기 한국어를 반환하므로 언어 전환 SSR 테스트 금지.
- 설정 shape 변경 시 `defaults` + `mergeSettings` + `version`(32→33) + `settings.test.ts`를 함께 갱신.
- 각 작업 후 대상 테스트, `npm run check`, Rust 변경 시 `cargo check`/`cargo test`. 완료 전 `npm run check`, `npm test`, `cargo test`, `npm run build`.
- 현재 버전 1.6.3 유지. 버전 범프/서명 릴리스/랜딩 배포는 범위 밖.
- 새 Rust 오류 코드를 만들지 않고 기존 코드(`config`, `extra`, `local_only`, `no_key` 등)를 재사용한다.

## Review Focus

- **비밀 노출:** `dev_trace_list`, 미리보기, 진단, 복사/내보내기 직렬화 결과에 sentinel API 키·Authorization·x-api-key·x-goog-api-key·민감 쿼리·Cue Air token/URL이 없어야 한다. 빈/짧은 루프백 키가 본문을 망가뜨리지 않아야 한다.
- **프롬프트 보안 규칙:** 오버라이드가 `SCREENSHOT_RULES`/각 모드의 JSON 계약을 제거하지 못하고, 플레이스홀더 1회 치환·누락 컨텍스트 보강·기본값 왕복 바이트 동일이 지켜져야 한다.
- **설정 우회:** 원시/요청 JSON이 `mergeSettings`·확인·admin 가드·`applySettingsPatch`를 우회하지 않고, partial request 섹션이 다른 필드를 리셋하지 않으며, `null`/배열 JSON이 설정을 초기화하지 않아야 한다.
- **트레이스 수명/용량:** generation으로 OFF/clear 후 in-flight finish 재삽입 차단, 스크린샷 OFF 시 기존 이미지 제거, maxEntries shrink trim, 총 8MiB/항목 수/본문 상한, UTF-8 안전 절단, 비활성 무수집.
- **프로토콜/미리보기 일관성:** Custom 직접 네이티브 경로/헤더가 정확하고(Google `?alt=sse` 보존, 모델 인코딩, Anthropic 버전 헤더), 내장/게이트웨이 동작이 불변이며, 미리보기가 실제 요청과 같은 검증/빌더를 사용해야 한다.

---

### Task 1: Settings v33 + developer settings helpers

**Files:**
- Modify: `src/stores/settings.ts`, `src/stores/settings.test.ts`, `src/overlay/settingsSync.test.ts`
- Create: `src/lib/developerSettings.ts`, `src/lib/developerSettings.test.ts`

**Interfaces:**
- 설정 타입/상수: `PROTOCOL_OVERRIDES`, `ProtocolOverride`, `DeveloperSettings`; `Settings.developer`.
- Actions: `setDeveloper(patch: Partial<DeveloperSettings>)` (최상위 얕은 병합), `setDeveloperRawLog(patch)`, `setDeveloperPromptOverrides(patch)` (setter에서도 상한/클램프).
- `DevPromptOverrides` (`choice?, choiceHighlight?, text?, free?, paraphrase?, repair?, extraInstruction?`), `DevOverrides` (`protocolOverride, fallbackProfileProtocol, promptOverrides: DevPromptOverrides | null`).
- `buildDevOverrides(s: Settings): DevOverrides | null`
- `serializeSettings(s: Settings): string` / `serializeRequestSettings(s: Settings): string`
- `requestSettingsSnapshot(s): Pick<Settings,'provider'|'answer'|'free'|'privacy'>`
- `containsSecretLikeKeys(value): boolean`
- `applyRawSettingsObject(parsed: unknown, current: Settings): { ok: true; next: Settings } | { ok: false; error: 'object'|'secret'|'admin' }` (admin은 Task 5 helper로 검사; 여기선 object/secret만)
- `applyRequestSettingsSubset(current: Settings, parsed: unknown): { ok: true; next: Settings } | { ok: false; error: 'object'|'unknown'|'secret' }`
- `buildPreviewArgs(s, mode: 'choice'|'text'|'free'): PreviewRequestArgs` (`PreviewRequestArgs` camelCase shape: preset, baseUrl, model, extraJson, answerType, mode, stream, paraphrase, highlight, language, level, freeInstruction, protocolOverride, promptOverrides, localOnly; `stream` rule는 `mode !== 'choice' && provider.streaming && !paraphrase && !(experimental.enabled && (provenance || clipboardOnly))`; free는 `mode:'free'`).
- `resetSettingsToDefaults(current: Settings): Settings` (`mergeSettings({})`, `onboarded:true`, `stealth.admin` 현재 값 보존)

**Steps:**
- [ ] **Step 1: 실패 테스트 작성**
  - `settings.test.ts`: `defaults.developer` 정확한 기본값, `mergeSettings({})` 기본값 포함, 유효/무효 타입/null/문자열/배열 처리, unknown key 제거, maxEntries 5..100, prompt 32,000자/extraInstruction 4,000자 절단, v32 데이터 마이그레이션 보존, setter 클램프, `mergePersisted` action 보존. `settingsSync.test.ts` fixture version 33.
  - `developerSettings.test.ts`: enabled=false → null; custom만 protocol override 유지, built-in은 auto; fallbackProfile custom일 때만 fallback override; 빈/공백 prompt/extraInstruction 생략; `applyRawSettingsObject(null/[]/"x")` object 오류; secret key 정규화(`api-key`, `x-api-key`, `accessToken`, `clientSecret`, 중첩 배열/객체) 검출, `provider.extraJson` 문자열은 미검사; raw full object가 누락된 `onboarded`를 현재 값으로 보존하고 나머지는 `mergeSettings` 정규화; `applyRequestSettingsSubset`이 부분 `provider:{model}` 적용 시 `preset/baseUrl/extraJson/fallbackProfile` 등 형제 필드와 다른 top-level 섹션을 보존(plain object 아닌 섹션은 object 오류), allowed 외 top-level key는 unknown 오류; serializers round-trip `mergeSettings(JSON.parse(serializeSettings(s)))` = `mergeSettings(s)`; resetSettingsToDefaults; buildPreviewArgs choice/text/free/highlight/stream/disabled/custom.
- [ ] **Step 2: `npm test -- src/stores/settings.test.ts src/lib/developerSettings.test.ts` 실패 확인.**
- [ ] **Step 3: 구현**
  - `settings.ts`에 타입/기본값/액션/`mergeSettings` 필드별 검증 추가, version 33.
  - `developerSettings.ts`에 순수 헬퍼 구현. raw JSON plain object 확인 후 secret 검사; `onboarded` 누락 시 `{...parsed, onboarded: current.onboarded}`로 merge. request subset은 `provider`/`answer`/`free`/`privacy` 각각 plain object 검사 후 `{...currentPlain.provider, ...parsed.provider}` 등 섹션별 필드 병합, `fallbackProfile`도 plain object 검사 후 `{...current.provider.fallbackProfile, ...parsed.provider.fallbackProfile}`로 병합한 뒤 전체 현재 설정에 얹어 `mergeSettings`. `currentPlain`은 store action을 제거한 Settings 스냅샷.
  - `formatJson`과 동일한 `JSON.stringify(v,null,2)` 사용.
- [ ] **Step 4: 테스트 통과 + `npm run check`.** Commit: `feat: add developer settings schema and helpers`.

---

### Task 2: Shared UI primitives and JSON draft helpers

**Files:**
- Modify: `src/components/ConfirmDialog.tsx`, `src/components/ConfirmDialog.test.tsx`
- Create: `src/components/WarningCallout.tsx`, `src/components/JsonEditorView.tsx`, `src/components/JsonEditor.tsx`, `src/components/useJsonDraft.ts`
- Create: `src/lib/jsonDraft.ts`, `src/lib/jsonDraft.test.ts`, `src/components/JsonEditor.test.tsx`

**Interfaces:**
- `ConfirmDialog` optional `children?: ReactNode` (description와 버튼 사이). 기존 props/동작 유지. SSR 테스트만 추가(기존 focus/Escape 테스트는 없음).
- `WarningCallout({ tone?: 'warning'|'danger'|'info'; title; children?; actions?; className? })`; 기존 warning 토큰(`border-warning/20 bg-warning/10 text-warning`) + lucide 아이콘, `role="note"`.
- `jsonDraft.ts`: `checkJson(text): {ok:true; value:unknown} | {ok:false; line?:number; column?:number}`, `isPlainObject`, `formatJson`, `diffJsonPaths(before, after, maxEntries?) -> JsonChange[]` (`{path, kind:'added'|'removed'|'changed', before?, after?}` + `truncated` 별도 결과? `diffJsonPaths` returns `{ changes: JsonChange[]; truncated: boolean }`), `lineGutter`.
- `JsonEditor` props: `{ label; value; validate(parsed): string | null; onApply(parsed): Promise<ApplyOutcome> | ApplyOutcome; hint?; minRows? }`
  - `ApplyOutcome = { ok: true } | { ok: false; cancelled?: boolean; error?: string }`.
  - 성공 시 dirty 해제; 부모의 정규화된 `value` 변화로 기준/텍스트 갱신. 실패/취소는 드래프트 유지, error 표시.
  - 외부 `value`가 편집 중 바뀌면 stale 표시 + Apply 비활성, Reset만 허용.
- `JsonEditorView` pure props: text, gutter, error, status, stale, dirty, diff, showDiff, handlers, disabled flags, hint, minRows; `useId`/label htmlFor/`aria-invalid`/`aria-describedby`(힌트+오류)/`aria-live`; `<textarea wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" className="select-text ...">`; 거터 `aria-hidden`, 동일 폰트/행간/패딩, scrollTop 동기화. Format/Reset(현재 기준값으로)/Review changes/Apply 버튼.

**Steps:**
- [ ] **Step 1: 실패 테스트**:
  - `jsonDraft.test.ts`: V8 `line X column Y`/`position N`/위치 없는 end-of-input 처리, format, nested object diff(after/before preview cap), array whole change, truncated flag, lineGutter, isPlainObject.
  - `JsonEditor.test.tsx` SSR: JsonEditorView renders label, gutter, error line/column, hint, stale notice/disabled apply, diff rows/truncated notice, select-text/wrap off/aria; WarningCallout; ConfirmDialog children slot.
- [ ] **Step 2: 테스트 실패 확인.**
- [ ] **Step 3: 구현.** `useJsonDraft` baseline ref/clean·success·stale 규칙 구현; JSON 엔진 메시지 미표시.
- [ ] **Step 4: 테스트 통과 + `npm run check`.** Commit: `feat: add JSON editor primitives`.

---

### Task 3: Rust in-memory trace module

**Files:**
- Create: `src-tauri/src/trace.rs` (inline `#[cfg(test)] mod tests`)
- Modify: `src-tauri/src/main.rs` (`mod trace;`)

**Interfaces:**
- 상수: `DEFAULT_MAX_ENTRIES = 30`, `MAX_BODY_BYTES = 64*1024`, `MAX_SCREENSHOT_BODY_BYTES = 2*1024*1024`, `MAX_SCREENSHOT_ENTRIES = 5`, `MAX_TOTAL_BYTES = 8*1024*1024`.
- `Trace` (Default, infallible poison recovery via `into_inner`; 내부 AtomicBool/Instant/Mutex).
- Types (serde camelCase `TraceEntry`/`TraceSnapshot`, `TraceAttempt`는 Debug/Clone/Serialize 금지):
  - `TraceOptions { enabled, include_screenshots, max_entries }`
  - `TraceRequest { kind: &'static str, preset, model, api, method: &'static str, url, headers: Vec<(String,String)>, body: Option<String>, secret: Option<String> }`
  - `TraceOutcome { status: Option<u16>, response_body: Option<String>, error: Option<String>, truncated: bool }`
  - `TraceEntry { seq, timestamp_ms, kind, preset, model, api, method, url, request_headers: Vec<TraceHeader>, request_body, request_truncated: bool, status, response_body, response_truncated: bool, error, duration_ms, image_included: bool }`
  - `TraceHeader { name, value }`, `TraceSnapshot { enabled, include_screenshots, max_entries, total_bytes, entries }`
- Methods:
  - `Trace::new() -> Self`
  - `#[cfg(test)] pub fn with_limits(...) -> Self` (테스트 상한 주입)
  - `set_options(&self, enabled, include_screenshots, max_entries)` — disabled면 clear + generation 증가, screenshots off면 기존 이미지 제거, max shrink trim; max clamp 5..100.
  - `clear(&self)` — generation 증가 + 비움.
  - `snapshot(&self) -> TraceSnapshot` — newest first; total bytes 포함.
  - `begin(&self, request: TraceRequest) -> Option<TraceAttempt>` — disabled면 None; options/secret/seq/generation 캡처; 요청 sanitize/이미지 제거 후 truncate; secret은 `!secret.is_empty() && len>=8`일 때만.
  - `finish(&self, attempt, outcome)` — 현재 enabled/generation 확인, 아니면 drop; sanitize/redact response + image strip(옵션 OFF면 요청/응답 모두) 후 truncate; ring에 삽입; count/total bytes/screenshot count 상한으로 오래된 것 제거.
  - `record(&self, request, outcome)` = begin+finish.
  - 공개 헬퍼: `pub fn append_capped_bytes(target: &mut Vec<u8>, chunk: &[u8], limit: usize) -> bool`, `pub fn sanitize_text(text, secret: Option<&str>, limit) -> (String, bool)`, `pub fn redact_url(url) -> String` (쿼리 전체 제거), `pub fn redact_headers(headers, secret) -> Vec<TraceHeader>` (허용 목록: content-type/accept/anthropic-version/user-agent/authorization/x-api-key/x-goog-api-key/x-opencode-session; auth/session 값은 비어있지 않으면 `<redacted>`; secret/패턴 마스킹), `pub fn omit_images_from_json(&mut Value)`, `pub fn omit_images_in_text(text) -> String`, `pub fn strip_entry_images(&mut TraceEntry)`.
  - 패턴 마스킹: `Bearer\s+\S+`, `sk-[A-Za-z0-9_-]+`, `AIza[0-9A-Za-z_-]+`, `(key|api_key|apikey|token|access_token)=...` 대소문자 무시.

**Steps:**
- [ ] **Step 1: 실패 테스트**:
  - disabled begin None/snapshot empty; set_options(false) clear; in-flight begin 후 clear/off 후 finish -> 미삽입(generation).
  - screenshots off 전환 시 기존 entry 이미지 scrub; maxEntries shrink trim; screenshot entries max 5; total bytes cap with `with_limits`; single oversized body truncation (UTF-8 Korean/emoji).
  - auth/header redaction: `Authorization`, `x-api-key`, `x-goog-api-key`, `x-opencode-session` value `<redacted>`, empty header value stays empty; `content-type`/`anthropic-version` preserved; sentinel key never in `serde_json::to_string(&snapshot)`; URL query stripped; response/error body key & Bearer/sk-/AIza/key= patterns redacted; empty/short secret does not corrupt.
  - images omitted by default (data URL, Anthropic source.data, Google inline_data.data); included when option on; request/response both scrubbed when option off; `image_included` final field true only when actually kept; total bytes accounting.
  - concurrent threads begin/finish/snapshot/clear no panic, seq monotonic/newest first.
- [ ] **Step 2: `cargo test --manifest-path src-tauri/Cargo.toml trace::tests` 실패 확인.**
- [ ] **Step 3: 구현 + `mod trace;` 등록.**
- [ ] **Step 4: trace 테스트 + 전체 `cargo test` 통과.** Commit: `feat: add in-memory AI trace ring buffer`.

---

### Task 4: Rust AI core — protocol override, prompts, preview builders

**Files:**
- Modify: `src-tauri/src/ai.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/main.rs`
- Modify: `src/lib/tauri.ts`, `src/stores/answer.ts`, `src/stores/answer.test.ts`
- Modify: `src/views/settings/AiTab.tsx`, `src/views/settings/ExamReadiness.tsx`, related tests
- Modify: `src-tauri/src/ai.rs`/`commands.rs` tests

**Interfaces:**
- Rust:
  - `Api::parse_override(&str) -> Result<Option<Api>, String>`; `Api::as_str`.
  - `resolve_protocol(preset, protocol: Option<Api>) -> Result<Option<Api>, String>`; `protocol_candidates(preset, primary, protocol) -> Result<Vec<Api>, String>` (모든 요청 루프/`test_connection`에서 사용; built-in Some은 `config`).
  - `Provider<'a> { ..., pub protocol: Option<Api>, pub prompts: Option<&'a PromptOverrides> }`.
  - `FallbackProfile { ..., protocol: Option<Api> }`; `resolve_fallback_profile(preset, base_url, model, local_only, protocol_override: Option<&str>) -> Result<Option<FallbackProfile>, String>`; `FallbackProfile::provider(&self, prompts: Option<&'a PromptOverrides>) -> Provider<'a>` (lifetime 명시).
  - endpoint/headers: `endpoint_for(preset, base_url, model, api)`, `endpoint_for_stream(preset, base_url, model, api)`; custom direct native (Chat/Responses Bearer; Anthropic `{base}/messages` + `x-api-key` if key + `anthropic-version` always; Google `append_path` with percent-encoded model + `:generateContent`, stream path + `query_pairs_mut().append_pair("alt","sse")` preserving base query; header `x-goog-api-key` if key); OpenCode gateway branches unchanged; shared `request_headers(preset, api, key, model?)` helper returns headers incl. content-type/opencode extras (used real request + trace later + preview).
  - `PromptOverrides` serde camelCase default: 6 Option<String> + extra_instruction; `sanitize(&self) -> Result<Option<Self>, String>` trim/empty→None/caps (32k template/4k extra; error `config`).
  - Prompt functions: default builders byte-identical; templates + mandatory footers split internally; override rendering one-pass placeholders + missing context auto-append + extraInstruction before footer; choice/choice_highlight separate footers; paraphrase/repair footer; thread prompts to all calls (verifier, fallback model/profile, consensus, stream, correction, paraphrase); `test_connection` no prompts.
  - `PromptDefaults { pub choice, pub choice_highlight, pub text, pub free, pub paraphrase, pub repair }` serde camelCase; `#[tauri::command] pub fn dev_prompt_defaults() -> PromptDefaults`.
  - `DevOverrides` serde camelCase default: `{ protocol_override: Option<String>, fallback_profile_protocol: Option<String>, prompt_overrides: Option<PromptOverrides> }`; `capture_and_answer` final arg `dev_overrides: Option<DevOverrides>`; `test_connection` final arg `protocol_override: Option<String>`.
  - `main.rs` register `dev_prompt_defaults`.
- TS:
  - `tauri.ts`: `DevPromptOverrides`, `DevOverrides`, `PromptDefaults`; `captureAndAnswer(..., devOverrides: DevOverrides | null = null)` → invoke args include `devOverrides` (camelCase object or null); `testConnection(..., protocolOverride = 'auto')` → invoke includes `protocolOverride`; `devPromptDefaults()` wrapper.
  - `answer.ts` reads settings snapshot already in run (`const settingsNow = useSettings.getState()`), passes `buildDevOverrides(settingsNow)` to `captureAndAnswer`; `answer.test.ts` expected arg list updated once.
  - `AiTab.tsx` `test()` passes `buildDevOverrides(useSettings.getState())?.protocolOverride ?? 'auto'`; `ExamReadiness.tsx` testConnection call also passes effective override or 'auto'. Update tests/mocks if needed.

**Steps:**
- [ ] **Step 1: 실패 Rust 테스트**: parse/resolve/protocol_candidates; custom endpoint/header snapshots all 4 APIs + stream with base query/trailing slash/model `org/model`; built-in gateway unchanged; body rules (Anthropic no temperature, reserved extra rejection, stream_options official OpenAI only); validation `validate_base_url`/`local_only`/`key_may_be_empty` not bypassed; wire tests with mock server for custom override primary/verifier/same-provider fallback/fallback profile/test_connection/test(ai::test)/preview builder later; fallback_profile built-in non-auto returns config.
  - Prompt tests: default builders exact outputs; `dev_prompt_defaults` loaded as override (+ no extraInstruction) reproduces default prompts byte-identical for all 6 targets; mandatory footers/choice vs highlight schemas always present; placeholders once + literals/unknown preserved; missing coords/language/level/instruction/text/raw auto-appended; extraInstruction ordering before footer; paraphrase/repair body tests; Rust caps/whitespace error/None; wire body contains override.
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현** (Provider/FallbackProfile/callsite/commands/wrappers/AiTab/ExamReadiness/answer wiring 포함).
- [ ] **Step 4: `cargo test`, `npm test -- src/stores/answer.test.ts src/views/settings/AiTab.test.tsx src/views/settings/ExamReadiness.test.tsx`(있다면), `npm run check`.** Commit: `feat: add protocol and prompt overrides`.

---

### Task 5: Shared settings apply extraction and AppTab integration

**Files:**
- Create: `src/lib/settingsApply.ts`, `src/lib/settingsApply.test.ts`
- Modify: `src/views/settings/AppTab.tsx`, `AppTab.test.tsx`
- Modify: `src/components/ConfirmDialog` usage/tests? description string in AppTab
- Modify: `src/lib/settingsBackup.ts` only if exports needed (keep parse pure)
- Modify: `src/views/settings/ModeTab.tsx` only if tray refresh extraction needed

**Interfaces:**
- `needsApplyConfirm(current: Settings, next: Settings): boolean` (정확한 필드 목록은 Spec §3.2)
- `applySettingsPatch(next: Settings): Promise<boolean>`
- `validateAdminUnchanged(current: Settings, next: Settings): boolean`
- `applySettingsPatch`: shell state set → existing native calls/errors → tray menu labels fire-and-forget → if !meetingHidden `void setTrayForMode(useAnswer.getState().mode).catch(() => logError('tray'))` (success bool 영향 없음). Mock trayDisplay in tests.

**Steps:**
- [ ] **Step 1: 실패 테스트**:
  - `needsApplyConfirm` truth table for every spec field (positive/negative); unchanged normalized false; prompt/protocol normalized comparison; effective cueAir only when experimental.enabled+air transitions false→true; guard both directions; admin both.
  - `validateAdminUnchanged` true/false.
  - `applySettingsPatch` calls expected tauri/trayDisplay functions, state set, logs error codes, returns booleans, tray refresh skipped when meetingHidden, tray failure logs `tray` but returns true if others succeed. Mock `../lib/tauri`, `../lib/trayDisplay`, `useAnswer` state reset; avoid importing startup sub side effects or mock.
  - AppTab profile/import tests: confirm dialog appears for guarded fields incl developer/guard/model/etc; admin-different import/profile rejected (no apply) and message shown; existing AppTab tests still pass. Update dialog description test assertions.
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현/AppTab 교체.**
- [ ] **Step 4: 테스트 + `npm run check`.** Commit: `refactor: share settings apply path`.

---

### Task 6: Rust trace integration and trace commands

**Files:**
- Modify: `src-tauri/src/commands.rs`, `main.rs`, `ai.rs`, `models.rs`
- Modify: `src/lib/tauri.ts`, `src/lib/startup.ts`, `src/stores/answer.ts`
- Modify tests: `src-tauri/src/ai.rs`, `models.rs`, `commands.rs`, `src/lib/startup.test.ts`, `src/stores/answer.test.ts`, `src/stores/answerPersist.test.ts`

**Interfaces:**
- `AppState.ai_trace: Trace` (Default `Trace::new()`).
- Commands:
  - `dev_trace_set_options(state, enabled: bool, include_screenshots: bool, max_entries: usize) -> Result<(), String>` (always Ok)
  - `dev_trace_list(state) -> Result<TraceSnapshot, String>`
  - `dev_trace_clear(state) -> Result<(), String>`
  Register in main.rs; TS wrappers `DevTraceSnapshot`/`DevTraceEntry`/`DevTraceHeader` types, `devTraceSetOptions`, `devTraceList`, `devTraceClear`.
- `Provider<'a>` gains `pub trace: Option<&'a Trace>`; update all literals.
- ai.rs:
  - `post_once`: begin trace with kind `"generate"`, actual URL/headers/body/secret; use `resp.text()` → JSON parse; `.text()`/JSON parse both map to `parse` as before; finish all exits.
  - `post_stream_once`: kind `"stream"`; raw SSE bytes separate `Vec<u8>` capped per trace options limit (`append_capped_bytes` with `max_body_limit(include_screenshots)` helper or use `MAX_BODY_BYTES`/screenshot limit); non-SSE/error body captured; finish all exits.
  - `post_api` retries each attempt traced automatically.
  - `test_connection`/verifier/fallback use Provider.trace so traced.
  - `models::list_models(client, preset, base_url, key, trace: Option<&Trace>)`: trace kind "models", method GET, headers sanitized, status/body/error; update command call and tests.
- `startup.ts`:
  - `syncDevTrace(s)` compares effective `(enabled: s.developer.enabled && s.developer.rawLog.enabled, includeScreenshots: s.developer.enabled && s.developer.rawLog.includeScreenshots, maxEntries: s.developer.rawLog.maxEntries)` with previous synced tuple; only call wrapper on change; catch ignore/`logError('trace')`? use existing error code fallback `'config'`? Better swallow errors like preference sync or log via `logError(errorCode(error,'config'))`? Spec says startup sync errors; choose `.catch(() => {})` to avoid noisy dev. `runStartup` initial call; subscription skip if overlay view dataset `'overlay'`.
- `answer.ts` `panicClear`: `void devTraceClear().catch(() => {})`; update mocks in answer.test.ts/answerPersist.test.ts.
- Tests: mock server trace success/error/parse error/retry count/multiple entries; stream SSE raw capture + text unchanged; disabled trace empty & wire identical; sentinel key absent serialized snapshot even in response body; headers redacted; models list traced (success/non-2xx); verifier/fallback/test_connection traced; commands trace options/list/clear behavior maybe via Trace directly + compile; startup sync calls with effective options only on changes & overlay skip; panicClear calls devTraceClear.

**Steps:**
- [ ] Step 1 failing tests; Step 2 verify; Step 3 implement; Step 4 cargo test + npm targeted/check. Commit: `feat: capture AI raw traces in memory`.

---

### Task 7: Rust request preview and runtime diagnostics commands

**Files:**
- Modify: `src-tauri/src/ai.rs`, `commands.rs`, `main.rs`
- Modify: `src/lib/tauri.ts`
- Tests in `ai.rs`, `commands.rs`

**Interfaces:**
- Types in `ai.rs` serde camelCase/default: `PreviewRequestArgs`, `RequestPreview`, `PreviewHeader { name, value }`, `PromptDefaults` already Task 4; `RuntimeDiagnostics` in commands.rs.
- `ai::build_preview(input: &PreviewRequestArgs, key: Option<&str>) -> Result<RequestPreview, String>` (no network; validation + shared builders):
  - validate mode/answer_type (`config`), protocol (`resolve_protocol`), `validate_base_url`, `validate_local_only`, extra via `merge_extra`.
  - mode precedence free > text > choice; stream only `stream && !paraphrase`; sample cursor/size `(0,0,1920,1080)` + note; key from secrets in command; `key_available = stored.is_some() || key_may_be_empty(preset, base_url)`; placeholder key headers for shape if no stored key, auth values `<redacted>`, actual non-sensitive values; URL sensitive query values masked only; body image omitted; notes for sample cursor, image omitted, paraphrase, no key/loopback.
- Command `dev_preview_request(state, input: PreviewRequestArgs) -> Result<RequestPreview, String>` (read key via `crate::secrets::get_key`; no provider_key error).
- Command `runtime_diagnostics(app, state) -> Result<RuntimeDiagnostics, String>` camelCase booleans (overlayCreated, overlayReady, captureInFlight, preCaptureCached, contentProtection, cueAirEnabled).
- `tauri.ts`: types + `PreviewRequestArgs`, `RequestPreview`, `RuntimeDiagnostics`; `devPreviewRequest(input)` invokes `invoke('dev_preview_request', { input })`; `runtimeDiagnostics()`.
- main.rs register both.
- Tests: preview for each API/stream/choice/text/free/paraphrase/highlight, sample note, missing key allowed & key_available semantics (remote missing false, loopback empty true), sentinel key absent from `serde_json::to_string(&preview)`, sensitive query masked/non-sensitive preserved (`alt=sse`, `api-version`), extra reserved/invalid errors, protocol built-in rejection, no network (mock server not called not needed since preview pure); runtime diagnostics struct serialization keys/booleans.

**Steps:** failing tests → implement → cargo test + npm check → commit `feat: add request preview and runtime diagnostics`.

---

### Task 8A: Trace UI and pure helpers

**Files:**
- Create: `src/lib/developerTrace.ts`, `src/lib/developerTrace.test.ts`
- Create: `src/views/settings/developer/TraceViewer.tsx`, `TraceDetail.tsx`
- Create: tests for exported pure `TraceDetail`/helpers (SSR in `TraceDetail.test.tsx` or `DeveloperSections` later)

**Interfaces:**
- `developerTrace.ts` types matching Rust (`TraceHeader`, `TraceEntry`, `TraceSnapshot` re-export/import from tauri types? Prefer types from `../lib/tauri` or duplicate structural; use tauri exported types). Functions: `filterTraceEntries(entries, query, status: 'all'|'ok'|'error')`, `stripTraceImages(entries)` (remove/placeholder every `data:image/` string in request/response and set imageIncluded false?), `buildTraceExport(snapshot)` (images stripped, includes metadata), `formatDuration(ms)`, `prettyJson(value)`, `safeTraceImage(url): string | null` (only allow `data:image/`).
- `TraceViewer`: reads settings developer rawLog, `useSettings` setters; `isTauri()` guard first paint; state entries/snapshot/loading/error/search/statusFilter/detailId/paused; on mount + manual refresh + interval (isTauri, not paused, 3s or 5s if includeScreenshots; cleanup on unmount); wrapper `devTraceList`; screenshot toggle calls `setDeveloperRawLog({includeScreenshots})` (with WarningCallout note); Clear confirm + `devTraceClear`; Copy selected (`stripTraceImages` on entry) via `copyText`; Export visible/all (`stripTraceImages`, Blob download `cue-trace.json`); errorMessage mapping; status via Presence; `TraceDetail` pure props `{ entry; onCopy }` with select-text pre blocks, image thumbnail only if `imageIncluded` and safe data URL.
- Note: no backend pause; label "Pause refresh".

**Steps:** failing pure/SSR tests; implement; `npm test -- src/lib/developerTrace.test.ts ...` + `npm run check`; commit `feat: add developer trace viewer`.

---

### Task 8B: Prompt/protocol, preview, diagnostics, maintenance sections

**Files:**
- Create: `src/views/settings/developer/PromptProtocolSection.tsx`, `RequestPreviewSection.tsx` (export `RequestPreviewView`), `DiagnosticsSection.tsx`, `MaintenanceSection.tsx`
- Create: `src/lib/developerDiagnostics.ts` + test, `src/lib/developerMaintenance.ts` + test
- Modify: `src/lib/modelCapabilities.ts` + test (`clearCapabilities`)
- Create SSR tests e.g. `DeveloperSections.test.tsx`

**Interfaces:**
- `PromptProtocolSection`: protocol selectors primary/fallback disabled unless custom (hint built-in auto & model list unaffected); `devPromptDefaults()` on mount/button with error status; target segmented 6 targets; template textarea draft; Load built-in/Clear override/Apply prompt; extra instruction textarea/Apply; placeholders hint; fixed rules note; `setDeveloper`/`setDeveloperPromptOverrides` (top-level fields via setDeveloper; nested via setDeveloperPromptOverrides); error/status. `isTauri()` first-paint fallback.
- `RequestPreviewSection`: exports pure `RequestPreviewView({ preview, mode })`; container mode segmented choice/text/free; calls `devPreviewRequest(buildPreviewArgs(settings, mode))` on mount/mode change/refresh; copy via `copyText`; shows api/protocol/candidates/method/url/headers/prompt/body/keyAvailable/notes; error via errorMessage; `!isTauri()` message; no auto polling network.
- `developerDiagnostics.ts`: `sanitizeBaseUrl(raw) -> string` (parse URL, return `${protocol}//${host}${pathname}` without userinfo/query/hash; invalid -> ''), `buildDeveloperDiagnostics(input, now)` explicit safe input types only; `diagnosticsToText(snapshot)` JSON pretty. Tests sentinel key/token/query/answers/secondary/extraJson absent; Cue Air input only enabled/lan/port; lastRequest allowlist.
- `DiagnosticsSection`: `isTauri()`; manual refresh button + initial load in effect; `Promise.allSettled` calls existing wrappers + `runtimeDiagnostics`; collect safe values into builder (CueAir port local extraction; access protected/defender handlers catch); display dl rows; Copy diagnostics via `copyText`; no auto polling.
- `developerMaintenance.ts`: re-export/use Task1 `resetSettingsToDefaults`; `clearCapabilities()` in modelCapabilities `localStorage` guard try/catch; helper `resetDeveloperSettings()` maybe; tests. `MaintenanceSection`: self-contained confirms (own ConfirmDialog for each destructive action incl reset all single confirm; no double modal; calls `applySettingsPatch(resetSettingsToDefaults(current))` directly; preserve admin/onboarded), clear capability cache, clear history/errors, clear profiles (`saveProfiles([])`, comment AppTab stale until remount), reset developer settings (`setDeveloper(structuredClone(defaults.developer))`; startup subscription syncs trace off; explicit devTraceSetOptions(false...) catch avoid duplicate? Choose rely on startup subscription? In Tauri without startup? Startup runs always main; tests mock; maybe explicitly call `devTraceSetOptions(false,false,defaults...)` catch then set state; but subscription also fires; harmless duplicate; spec says rely or avoid race. Let's choose setDeveloper resets, startup subscription handles backend; if !isTauri skip. For tests, mock `setDeveloper`? Simpler section just setDeveloper; maintenance helper tests reset helper behavior only), re-apply runtime settings, refreshInput, cleanupUpdateFiles (formatBytes from updates). Confirm text lists guard/contentProtection/cueAir resets. No privileged functions. Status/error via Presence.
- Export/pure SSR tests for `RequestPreviewView` (redacted header, image omitted, notes) etc.

**Steps:** failing tests → implement → targeted tests + check → commit `feat: add developer tool sections`.

---

### Task 9: DeveloperTab gate/container, settings/request JSON, SettingsHome wiring

**Files:**
- Create: `src/views/settings/DeveloperTab.tsx`, `developer/DeveloperGate.tsx`, `DeveloperWarningDialog.tsx`, `SettingsJsonSection.tsx`, `RequestJsonSection.tsx`, `useSettingsApply.tsx`
- Create tests: `DeveloperTab.test.tsx`, `DeveloperGate.test.tsx` (or one file)
- Modify: `SettingsHome.tsx`

**Interfaces:**
- `useSettingsApply`: hook `{ requestApply(next: Settings): Promise<ApplyOutcome>; confirmDialog: ReactNode }`; checks `validateAdminUnchanged(current,next)` before confirm -> `{ok:false,error:...}`; needsApplyConfirm -> pending ConfirmDialog await; cancel -> `{ok:false,cancelled:true}`; confirm -> `await applySettingsPatch(next)` -> `{ok:true}` (store updated; runtime failure logged by apply; maybe status handled by section? Could return `{ok:true}`; sections can show applied status; if applySettingsPatch false maybe still ok; optional `runtimeOk` not in ApplyOutcome; skip).
- `DeveloperGate({ developer, onChange })` props-based; OFF card with Enable button + hidden-warning restore; clicking Enable (stateful) shows DeveloperWarningDialog when showWarnings; `onConfirm(dontShowAgain)` onChange({enabled:true, ...(dontShowAgain?{showWarnings:false}:{})}); ON banner + "Don't show again" (`{showWarnings:false}`) or hidden strip + restore (`{showWarnings:true}`); master Toggle off (`{enabled:false}`). Uses WarningCallout/ConfirmDialog children checkbox.
- `DeveloperWarningDialog({ onCancel, onConfirm })`: ConfirmDialog danger + local checkbox; title/description per spec.
- `DeveloperTab` default container: reads developer/setDeveloper; if !developer.enabled render DeveloperGate only; else DeveloperGate + SettingsJsonSection + RequestJsonSection + PromptProtocolSection + RequestPreviewSection + TraceViewer + DiagnosticsSection + MaintenanceSection. Export `DeveloperPanels` props view for SSR enabled-state maybe (developer + onChange + children? Could render same sections but sections use store initial; SSR initial Korean only; at least `DeveloperGate`/dialog tested directly). For SSR default OFF test `<DeveloperTab/>` doesn't render section titles.
- `SettingsJsonSection`: baseline `serializeSettings(useSettings.getState())`? To re-render baseline when settings change use selector serialized; `JsonEditor` value baseline; validate: `applyRawSettingsObject(parsed, current)` mapping errors to Korean/English text via `t()` (`Settings JSON must be an object`, `Secret-like keys are not allowed`, etc.) and admin check; onApply calls `requestApply(next)`, returns ApplyOutcome; after ok status "Settings applied."; hint.
- `RequestJsonSection`: baseline `serializeRequestSettings`; validate `applyRequestSettingsSubset`; error messages; onApply admin validate + requestApply; hint request-time extraJson validation caveat.
- `SettingsHome`: import lazy `DeveloperTab`; TABS add `'developer'` after `'experimental'`; LABELS `developer: ['Developer','개발자']`; DESCRIPTIONS; ICONS `Code2`; export `TABS`; content wrapper conditional max width; nav class `min-h-0 flex-1 overflow-y-auto` and footer stays; render branch.

**Steps:** failing SSR/metadata tests (`DeveloperTab` default OFF, `DeveloperGate` props states, `DeveloperWarningDialog` markup, SettingsHome TABS includes developer) → implement → targeted tests + `npm run check` → commit `feat: add gated developer tab`.

---

### Task 10: Locales, i18n coverage, docs

**Files:**
- Modify: `src/locales/ja.ts`, `zh-CN.ts`, `ru.ts`
- Create: `src/lib/developerStrings.ts` maybe export list + `src/developerI18n.test.ts`
- Modify: `docs/AGENTS.md`, `README*.md` (5), `docs/ARCHITECTURE.md`, `docs/AI_HARNESS.md`, `docs/OUT_OF_SCOPE.md`, `docs/IDEAS.md`, `docs/PROVIDER_COMPATIBILITY.md`, `docs/CHANGELOG.md`

**Interfaces:**
- All new `t('English','한국어')` keys from Task 2/8A/8B/9/SettingsHome developer entries added to ja/zh-CN/ru dictionaries. Coverage test scans source files (`DeveloperTab.tsx`, `developer/*.tsx`, `JsonEditor*.tsx`, `WarningCallout.tsx`) for `t('...', '...')` English first arg + explicitly adds SettingsHome developer LABEL/DESCRIPTION/title; asserts each key exists in each dictionary with non-empty value (allows same-as-English universal terms). Use fs read; handle regex escaping.
- No new ERRORS entries (no new Rust error codes), so `i18n.test.ts` remains checking existing.
- Docs:
  - AGENTS: settings version 33 + developer fields, security invariant (trace memory-only/redacted/no keys/upload), checklist "Developer tab changes", lazy chunk/tab list.
  - README×5: settings/data or privacy section one bullet: Developer tab opt-in for technical users, raw trace memory-only, no keys/images upload; real translations, preserve warnings.
  - OUT_OF_SCOPE: narrow "일반 사용자용 로컬 진단/로그 내보내기" exclusion; developer mode local trace allowed, manual copy/export only, memory-only/auto persistence forbidden, no keys/images in copy/export, no upload; permanent constraint. Mirror IDEAS row + decision.
  - ARCHITECTURE: FE map, schema v33, new storage? No trace storage (memory only); code map, invariant default OFF.
  - AI_HARNESS: raw trace redaction/caps/generation/attempt coverage note; prompts overrides mandatory rules; protocol override custom-only native endpoints.
  - PROVIDER_COMPATIBILITY: custom protocol override table (Chat/Responses/Anthropic/Google direct paths/headers; list_models unchanged; built-ins auto only).
  - CHANGELOG Unreleased additions/fixes; update test counts after final run in Task 11.

**Steps:** scan keys/translate; update docs; `npm test -- src/developerI18n.test.ts src/i18n.test.ts`, `npm run check`; commit `docs: document developer tab and trace privacy`.

---

### Task 11: Final verification, parallel reviews, real render check

**Steps:**
- [ ] Full checks: `npm run check`, `npm test`, `cargo test --manifest-path src-tauri/Cargo.toml`, `npm run build`, optionally `cargo check --release -j 1`.
- [ ] Parallel reviewer subagents (user-requested):
  1. Rust security/trace reviewer
  2. Frontend state/UI/a11y reviewer
  3. Tests/i18n/docs reviewer
  Main reviews each; fixes; reruns checks.
- [ ] Real render: `npm run dev -- --host 127.0.0.1 --port 1420` with browser tool; seed localStorage settings onboarded true (developer off and on via separate reloads) and verify Developer tab renders gate/sections without crash under no Tauri IPC, no console errors except favicon; close tab/stop server.
- [ ] Manual checklist for Tauri-only (report): `npm run tauri dev` — enable modal/don't show again/restore, full/request JSON apply/confirm/admin reject, preview redACTION/image placeholder/key missing, prompt load/apply/preview, custom protocol test connection, trace live/screenshot toggle/clear/export, diagnostics copy, maintenance confirms/reset, disable dev clears trace.
- [ ] Update CHANGELOG test counts; commit/push `origin main`; working tree clean.
