# Cue — AGENTS.md

Windows 10/11 x64 전용 시험 보조 데스크톱 앱. React 19 + Vite + Tailwind v4 프론트, Tauri v2(Rust) 백엔드.
서버·계정·텔레메트리 없음. 모든 상태는 로컬, API 키는 Windows 자격증명 관리자(keyring)에만 저장.

## 환경

- Windows 10/11 x64, Node.js/npm, Rust stable(MSVC), WebView2. Tauri 빌드가 NSIS를 내려받는다.
- 패키지 매니저는 **npm**(`package-lock.json`). bun 금지.
- 프론트·Rust 모두 Windows에서 빌드/테스트한다. Linux에서 Rust 빌드/테스트를 기대하지 말 것.

## 명령

| 명령 | 용도 | 비고 |
| --- | --- | --- |
| `npm ci` | 의존성 설치 | lockfile 기준 |
| `npm run check` | `tsc --noEmit` | 유일한 정적 검사 |
| `npm test` | vitest | `npm test -- src/lib/answer.test.ts` |
| `npm run dev` | Vite만 실행 | 포트 1420, Tauri IPC 없음 |
| `npm run tauri dev` | 실제 앱 | Windows 필요 |
| `npm run build` | check + vite build | 프론트 배포 빌드 |
| `cargo check --manifest-path src-tauri/Cargo.toml` | 빠른 Rust 컴파일 확인 | Windows |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Rust 테스트 | Windows |
| `npm run tauri build` | release + NSIS | **서명 키 필수**. 키가 없으면 릴리스용 `.sig`를 만들 수 없다. `latest.json`은 릴리스 시 직접 생성·업로드. `src-tauri/target/release/bundle/nsis/` |
| `npm run icon` | 아이콘 재생성 | 아이콘 변경 시만 |

- 검증 순서: `npm run check` → `npm test` → (Rust 변경 시) `cargo test` → 릴리스는 `npm run tauri build`.
- `cargo fmt`는 강제가 아니고 저장소가 rustfmt-clean이 아니다. 전체 재포맷으로 불필요한 diff를 만들지 말 것.
- `npm run dev`에서 `isTauri()`가 false라 invoke가 `'network'`로 거부된다. UI 확인용.

## 구조

- **창은 `tauri.conf.json`이 아니라 `src-tauri/src/windows.rs`에서 코드로 만든다.** 설정의 `"windows": []`는 비어 있는 게 정상. main/overlay 두 웹뷰가 같은 `index.html`을 쓰고 `App.tsx`가 웹뷰 label로 분기한다(`?view=` 아님). config에 창을 추가하면 중복 생성된다.
- 오버레이는 시작 시 만들지 않고 첫 `show_overlay`/`capture_and_answer(prepare_overlay)` 때 생성한다. `OverlayView`가 `overlay_ready`를 호출해야 첫 payload가 표시되며, `capture_protection_status.overlay`는 생성 전 `null`이다. 오버레이/플래시/텍스트/자유 모드가 켜져 있으면 답변 단축키 보조키가 눌린 순간 `set_overlay_prewarm`/`shortcut.rs`가 오버레이를 미리 생성한다.
- 마우스 전용 트리거는 클릭을 차단하지 않는다. 길게 누르기 클릭은 대상 앱에 전달되며, 테스트 모드만 `gesture-test` 이벤트를 발행하고 캡처·AI를 실행하지 않는다.
- Rust (`src-tauri/src/`): `main.rs`(CLI 모드 `--background`, `--elevated`, `--guard`, `--system`, `--service`, `--admin-setup`, `--admin-prepare`, `--admin-teardown`, single-instance, setup), `commands.rs`(invoke 커맨드·`AppState`·HTTP 클라이언트), `updates.rs`(GitHub Releases 업데이트 확인·다운로드·서명 설치), `ai.rs`(프롬프트·프리셋/API 라우팅·base URL 검증·HTTP·파싱·재시도), `trace.rs`(메모리 전용 AI 원시 트레이스 링 버퍼·마스킹), `capture.rs`(GDI 캡처·커서 모니터·축소·크롭), `shortcut.rs`(저수준 키보드 훅, Tauri 플러그인 아님), `guard.rs`/`elevation.rs`(워치독·예약 작업·서비스·UAC·ProgramData 상태), `windows.rs`(main/overlay 창·DPI·스텔스·캡처 보호), `tray.rs`, `meeting.rs`, `led.rs`, `brightness.rs`, `models.rs`, `secrets.rs`.
- Frontend: `src/lib/tauri.ts`의 래퍼로만 invoke한다(컴포넌트 직접 invoke 금지). `src/App.tsx`가 main/overlay를 label로 분기. 설정 탭은 `src/views/settings/*`(개발자 탭은 `DeveloperTab.tsx` + `developer/*`, 외부 편집기 카드는 `developer/ExternalEditorCard.tsx`), 오버레이는 `src/overlay/*`.
- 사이트·랜딩: `landing/`은 Cue 소개·다운로드 랜딩(모노크롬, `/privacy`·`/terms`·`/legal` 포함)을 Cloudflare Worker `cue-landing`의 `https://cue.neikos.kr`에 배포한다. `site/`는 문제 풀이·채점·정답 API 없이 Cue 기능 테스트 화면과 범용 프롬프트만 제공하는 Cue Test Lab을 Cloudflare Worker `cue-test-lab`의 `https://cue-lab.neikos.kr`에 배포한다. `docs/test-exam.html`은 제거했다.
- 저장소: 설정은 zustand persist `cue-settings`(`src/stores/settings.ts`, `version: 33`, `mergeSettings`). 자유 모드(`free`), 마우스 전용 트리거(`mouse`: hold/shake, ms/px 값), 교차 검증(`provider.consensus`/`verifyModel`), 대체 모델(`provider.fallbackModel`), 다른 공급자 대체 프로필(`provider.fallbackProfile`), 로컬 전용(`privacy.localOnly`), 마지막 답 단축키(`last.show`/`copy`), 서술형 스트리밍(`provider.streaming`), 토큰 사용량 표시(`answer.showUsage`), 서술형 답변 위치(`display.textPosition`, `cursor` 포함), 실험실(`experimental.enabled`/`predictive`/`highlight`/`cueAir`/`clipboardOnly`/`provenance`/`showWarnings`), 개발자(`developer.enabled`/`showWarnings`/`protocolOverride`/`fallbackProtocolOverride`/`rawLog.{enabled,includeScreenshots,maxEntries}`/`promptOverrides.{choice,choiceHighlight,text,free,paraphrase,repair}`/`extraInstruction`; 기본 OFF, rawLog.maxEntries 5~100·기본 30), 회의 감지 기준(`stealth.meetingPolicy`), 포커스 손실 숨김(`stealth.hideOnBlur`), 테마·강조 색(`appearance.theme`: dark/light/system, `appearance.accent`: system/amber/blue/violet) 설정을 포함한다. 개발자 설정의 JSON 편집·가져오기·일괄 적용은 `src/lib/developerSettings.ts`와 공용 `src/lib/settingsApply.ts`를 거치고, 탭의 직접 토글은 zustand setter(`setDeveloper`/`setDeveloperRawLog`/`setDeveloperPromptOverrides`)를 쓴다. 트레이스는 저장소가 아니라 `AppState.ai_trace` 메모리에만 있다. 답변 기록/오류 로그는 `cue-history`/`cue-errors`. 프로필은 `cue-profiles`(`src/lib/settingsBackup.ts`). 업데이트 UI 상태는 `src/stores/updates.ts`, 마지막 확인 시각은 localStorage `cue-update-check`.
- 오류: Rust는 문자열 코드(`no_key`, `busy`, `http_401`, `config`, `defender` …)로 반환하고 `src/i18n.ts::ERRORS`에서 en/ko로 매핑한다. **새 오류 코드는 반드시 `ERRORS`에 쌍으로 추가** — 없으면 raw 코드가 UI에 노출된다.
- NSIS 훅: `src-tauri/windows/hooks.nsh`. 설치/제거 시 Run 키·예약 작업·서비스·ProgramData 정리를 유지한다. 업데이트는 `/UPDATE`라 `PREUNINSTALL`/`POSTUNINSTALL`은 실행되지 않고 `PREINSTALL`/`POSTINSTALL`만 실행된다. `POSTINSTALL`의 `--admin-prepare` 실패는 업데이트 모드에서 `admin-prepare.failed` 마커로 남긴다.
- 문서: 사용법 `README.md`·`README.en.md`·`README.ja.md`·`README.zh-CN.md`·`README.ru.md`, 기여 안내 `CONTRIBUTING.md`, 랜딩 안내 `landing/README.md`, Test Lab 안내 `site/README.md`, 아키텍처 `docs/ARCHITECTURE.md`, AI 하네스·시스템 프롬프트 `docs/AI_HARNESS.md`, 아이디어·결정 `docs/IDEAS.md`, 변경 기록 `docs/CHANGELOG.md`, AI 파라미터 프리셋 `docs/AI_PARAMETER_PRESETS.md`, 릴리즈 체크리스트 `docs/RELEASE_CHECKLIST.md`, 공급자 호환성 `docs/PROVIDER_COMPATIBILITY.md`, 제외 범위 `docs/OUT_OF_SCOPE.md`, 시험 부정행위 법적 위험 `docs/LEGAL_RISKS.md`.
- 라이선스: `LICENSE`의 PolyForm Noncommercial 1.0.0(비상업·판매 금지)으로 제공한다. 문서·랜딩·앱 정보 화면의 라이선스 표기를 함께 유지한다.
- 기능 제안·계획 전에 `docs/OUT_OF_SCOPE.md`를 읽고, 사용자가 방향을 바꾸지 않은 제외 항목을 다시 제안하지 않는다.

## 불변식

- **보안/네트워크**: 내장 프리셋(opencode/OpenAI/Google/Anthropic)의 키와 캡처는 `ai.rs::validate_base_url` 덕분에 공식 엔드포인트로만 전송된다. 이 검증을 느슨하게 하거나 프리셋 base URL을 사용자 입력으로 덮어쓰게 만들지 말 것. 커스텀 URL은 HTTPS 또는 루프백 HTTP만 허용하고, HTTP 클라이언트는 리다이렉트를 추적하지 않는다(`commands.rs`). 모델 목록 URL 예외는 `models.rs`. 키 없는 요청은 `custom` + 루프백 URL에만 허용하고(`ai.rs::key_may_be_empty`), 원격 HTTPS·내장 프리셋에 빈 키를 허용하지 말 것. 서버·계정·텔레메트리·분석 호출을 추가하지 말 것. API 키는 keyring에만 저장하고 로그·설정 내보내기에 포함하지 말 것.
- **AI 요청**: OpenCode/Anthropic 네이티브 엔드포인트는 `temperature`를 거부한다. 요청 바디에 넣지 말 것. `extraJson`은 `temperature`, `model`, `messages`, `input`, `contents`, `stream`, `stream_options`를 덮어쓸 수 없다(`ai.rs::merge_extra`). 스트리밍은 서술형·자유 모드에만 쓰고, `stream_options.include_usage`는 공식 OpenAI 프리셋에만 넣는다(OpenCode는 400 위험).
- **캡처**: 커서가 있는 모니터만, 장변 1920 이하로 축소하고 커서 좌표도 같은 비율로 변환한다. 크롭은 1600×1000, `capture_in_flight`로 중복 실행을 막는다. 픽셀 상한은 40M(`capture::capture_fits`), GDI 비트맵은 `GetDIBits` 전에 DC에서 선택 해제한다.
- **오버레이 DPI**: 배지/텍스트 크기는 창의 `scale_factor`가 아니라 대상 모니터의 DPI(`windows::monitor_scale`)로 계산한다.
- **Developer/트레이스**: 개발자 모드는 보안 경계가 아니다. 기본 OFF·경고 게이트를 유지하고, 꺼져 있으면 오버라이드를 Rust로 보내지 않는다(`buildDevOverrides` → null). AI 원시 트레이스는 `trace.rs`의 메모리 전용이며 자동·백그라운드 디스크 저장, localStorage·프로필·설정 내보내기, 서버 업로드·텔레메트리를 금지한다. 기본 OFF이고 트레이스 OFF/개발자 모드 OFF/패닉 클리어/종료 시 비우며, URL 쿼리 제거·허용 목록 헤더와 비밀 값 마스킹을 유지한다. API 키는 트레이스·미리보기·진단·로그에 넣지 않는다. 스크린샷/이미지 데이터(및 원시 스크린샷 바이트)는 미리보기·진단·로그와 트레이스 복사/내보내기에서 제외된다. 원시 트레이스는 기본적으로 요청/응답 본문을 마스킹된 텍스트로만 표시·보관하고 이미지 데이터는 `<image omitted>`로 제거한다. 사용자가 `includeScreenshots`를 명시적으로 켰을 때만(기본 OFF) 스크린샷 바이트를 메모리에 보관해 상세/썸네일에 표시하며, 복사/내보내기에서는 항상 이미지를 제거한다. 프로토콜 오버라이드는 Custom(주/대체 프로필)만 허용하고 내장 프리셋에는 적용하지 않는다(`resolve_protocol`). 프롬프트 오버라이드는 대상별 32,000자, 추가 지시문은 4,000자 상한과 플레이스홀더 1회 치환, 고정 안전·출력 footer를 유지한다. JSON·프롬프트 편집은 앱 내 편집기가 아니라 `%TEMP%\Cue\developer` 고정 파일을 외부 편집기로 열어 저장 시 자동 적용하며, 이전/원래대로 되돌리기 기록은 메모리에만 둔다. 관리자 권한에서는 외부 편집기 열기를 거부한다(`dev_editor_open`). JSON 편집 적용은 `validateAdminUnchanged`로 관리자 모드 변경을 거부하고 비밀 유사 키를 거부한다. 임의 헤더·URL·요청 바디 필드 덮어쓰기, 셸/CLI/관리자 자동화를 추가하지 말 것.
- **설정 마이그레이션**: shape를 바꾸면 `defaults` + `mergeSettings` + `version`을 함께 올리고 `settings.test.ts`를 갱신한다. 기존 사용자 설정이 깨지면 안 된다.
- **보호 기능**: guard/elevation은 서비스 설정을 HKLM `Software\Cue`(`App`, `User`)에 저장하고 `C:\ProgramData\Cue` ACL을 SYSTEM/Administrators Full + Users RX로 강제한다. 예약 작업(`Cue Elevated`, `Cue Guard`, `Cue Guard Boot`, `Cue Guard System`), 서비스(`CueWatchdog`), HKCU Run 키를 만든다. 관리자 모드가 실행할 exe는 Program Files 또는 설치 프로그램이 `--admin-prepare`로 만든 `C:\ProgramData\Cue\cue.exe` 보호 복사본이어야 한다(`elevation::is_admin_path`). 설치 폴더가 사용자 쓰기 가능해도 관리자 모드는 그 경로를 실행하지 않는다. HKLM `User`가 없으면 `/RU` 없는 작업을 만들지 않는다. 프로그램 마커가 있으면 비관리자 실행도 보호 복사본으로 자동 재실행된다. 에이전트가 `taskkill`/`sc`/`schtasks`로 앱 상태를 바꾸지 말 것.
- **업데이트**: 엔드포인트는 `https://github.com/gguatit/cue/releases/latest/download/latest.json` 고정 HTTPS. 서명 검증(`pubkey`, `requireSignedVersion`)을 끄거나 느슨하게 하지 말 것. `TAURI_SIGNING_PRIVATE_KEY`/`_PASSWORD`는 `%USERPROFILE%\.tauri\cue\`에만 두고 저장소·로그·설정 내보내기에 넣지 말 것. 키를 분실하거나 교체하면 기존 사용자는 수동 설치해야 한다. 업데이트는 사용자 클릭 후 NSIS `/P /UPDATE /R`로 실행하며, uninstaller 훅을 호출하지 않아 제거 정리를 보존한다. draft/prerelease는 `/releases/latest`에 노출되지 않는다. 확인·다운로드 요청에는 `Cache-Control`/`Pragma: no-cache`를 붙여 프록시의 오래된 release 리다이렉트를 피한다.

## 코드 규칙

- 사용자 노출 문자열은 전부 `t('English', '한국어')` / `useT()`를 거친다. 기본 언어는 ko, UI 언어는 ko/en/ja/zh-CN/ru이며 `src/locales/{ja,zh-CN,ru}.ts`가 영어 키를 번역한다. 새 영어 문자열은 세 로케일 사전에도 추가하고, Developer 탭·`ExternalEditorCard`·`WarningCallout`·`SettingsHome`/`AppTab` 소스 문자열은 `src/developerI18n.test.ts` 커버리지를 통과해야 한다. 동적 값은 `t('...{value}...', '...{value}...').replace(...)`로 다룬다. 하드코딩 금지. README·CHANGELOG·다른 문서는 한국어(README는 5개 언어), 커밋 제목은 영어 Conventional Commits(`feat:`, `fix:`, `docs:`).
- TypeScript: 세미콜론 없음, 작은따옴표, 2칸 들여쓰기. 주변 코드를 따른다.
- 주석은 "왜"만 한 줄. `ponytail:` / `shortcut:` 접두 주석은 알려진 한계·차후 업그레이드 지점 표시 관례다.
- 테스트는 대상 파일 옆 `*.test.ts(x)`. **DOM/jsdom 없음** — vitest environment는 `node`이고 `src/test/setup.ts`는 localStorage 스텁만 넣는다. 컴포넌트 테스트는 `renderToStaticMarkup`으로 HTML 문자열을 검증한다. @testing-library/jsdom을 추가하지 말 것.
- Rust 테스트는 파일 하단 `#[cfg(test)] mod tests`, Windows API 없이 계산 가능한 순수 함수(좌표·크기·파서·URL 검증) 위주.

## 커밋·푸시

- 작업이 끝나면(코드·문서·설정 변경) 사용자의 별도 요청을 기다리지 않고 관련 변경을 커밋하고 `origin main`에 푸시한다. 비밀키·빌드 산출물·임시 파일은 커밋하지 않는다.
- 릴리스에 포함되는 변경이면 버전·CHANGELOG·서명 빌드·릴리스 게시와 커밋·푸시를 같은 작업 단위로 끝낸다. 릴리스와 `main`이 서로 다른 상태를 가리키지 않게 한다.
- 푸시가 토큰 scope 등으로 실패하면 작업을 끝난 것으로 보고하지 말고 즉시 원인과 남은 파일을 알린다.

## 변경 체크리스트

- 새 invoke 커맨드: `commands.rs` 구현 → `main.rs` `invoke_handler` 등록 → `src/lib/tauri.ts` 래퍼.
- 새 사용자 문자열/오류: `t()` en/ko + `ERRORS` 쌍.
- 새 설정: `defaults`/`mergeSettings`/`version`/`settings.test.ts`.
- 실험 기능 변경: `settings.ts`의 `experimental`, `ExperimentalTab.tsx`의 경고·마스터·하이라이트 미리보기, `answer.ts`의 highlight/predictive, `windows.rs`의 cursor/auto-fit, `commands.rs`의 overlay payload·pre-capture, `shortcut.rs`의 predictive, `ai.rs`의 optional highlight box를 함께 확인한다. 실험 기능은 기본 OFF와 실험실 경고를 유지한다. 커서 밀착 답변은 표시 탭의 `display.textPosition='cursor'`로 정식 제공한다.
- Cue Air 변경: `air.rs`·`air_page.html`, `commands.rs`의 `cue_air`/`publish_air`/`regenerate_cue_air`, `answer.ts`의 publish, `ExperimentalTab.tsx` QR/재생성/토글, `startup.ts` 동기화를 함께 확인한다. 서버는 기능을 켤 때만 열고, 최신 답변만 제공하며, 끄거나 종료하면 즉시 닫는다. 재생성은 기존 서버를 닫고 새 토큰·포트로 열어야 한다.
- 보호 복구 변경: `elevation.rs::ProtectionStatus`/`can_repair_admin`, `commands.rs::repair_protection`, `SecurityTab.tsx`의 진단 행·권한 복구·진단 복사, `securityRepair.test.ts`를 함께 확인한다. 복구는 사용자 클릭과 UAC로만 시작하고, 보호 의미를 자동으로 약화하지 않는다.
- 새 오류: `ERRORS` en/ko. 업데이트 오류는 `update_check`, `update_install`, `update_signature`, `update_unavailable`, `update_busy`, `update_disk`.
- 창/오버레이 변경: `windows.rs`와 `App.tsx` label 분기, DPI·음수 좌표 테스트 확인.
- 업데이트 변경: `updates.rs` + `commands.rs` + `main.rs` 등록 + `src/lib/tauri.ts` 래퍼 + `src/stores/updates.ts`. `npm run check`, `npm test`, `cargo test` 후 서명 빌드로 `.sig`/`latest.json` 확인.
- 자유 모드/교차 검증 변경: `settings.ts` v17, `shortcut.rs`의 free 버튼, `ai.rs`의 free prompt/consensus, `commands.rs`의 mode/consensus 인자, `answer.ts`의 텍스트/검증 표시, `OverlayView.tsx`의 일치 배지를 함께 확인. README의 **자유 모드 추천 지시문**도 유지한다.
- 마우스 전용 트리거 변경: `settings.ts`의 `mouse`, `shortcut.rs`의 `MouseTriggerConfig`/`GestureDetector`/`set_mouse_trigger`/`set_gesture_test`, `commands.rs`·`main.rs` 등록, `tauri.ts` 래퍼, `startup.ts` 동기화, `MouseTriggerCard.tsx`의 프리셋·고급 값·테스트를 함께 확인한다.
- 회의 감지 변경: `settings.ts`의 `stealth.meetingPolicy`, `meeting.rs`의 process/window 신호, `commands.rs`의 `meeting_active`/`meeting_signals`, `SecurityTab.tsx`의 선택·신호 표시를 함께 확인한다.
- 로컬 LLM 변경: `ai.rs::key_may_be_empty`, `commands.rs::provider_key`, `api_headers`/`models.rs`의 빈 키 처리, AI 탭의 Ollama/LM Studio 버튼을 함께 확인한다.
- Developer 탭 변경: `settings.ts`의 `developer`(v33)와 `developerSettings.ts`/`settingsApply.ts`, `externalEditor.ts`, `trace.rs`의 마스킹·상한·generation, `ai.rs`의 프롬프트 footer/플레이스홀더/프로토콜 Custom 게이트·요청 미리보기, `commands.rs`/`main.rs`의 `dev_prompt_defaults`/`dev_preview_request`/`dev_trace_*`/`dev_editor_*`/`runtime_diagnostics`, `startup.ts`의 effective 트레이스 옵션 동기화(오버레이 뷰 제외), `DeveloperTab.tsx`·`developer/*`·`ExternalEditorCard`·`WarningCallout`, `src/developerI18n.test.ts`와 3개 로케일, 관련 docs를 함께 확인한다. 실제 Tauri 수동 체크: 개발자 모드 경고/해제, 외부 편집기 열기/저장 자동 적용/이전·원래대로 되돌리기와 관리자 가드, 미리보기 마스킹, 프롬프트/프로토콜, 트레이스 캡처/복사/내보내기 이미지 제거, 진단 복사, 유지보수.
- 변경 후: `npm run check`, `npm test`, (Rust) `cargo test`; 릴리스는 `npm run tauri build`.
- 빌드 산출물: 최신 릴리스만 `src-tauri/target/release/`와 `artifacts/`에 두고, `artifacts/`에는 `Cue_<version>_x64-setup.exe`, `cue.exe`, `SHA256.txt`만 유지한다.
- 프로젝트 용량: `src-tauri/target/**/*.pdb`(디버그 심볼, 빌드 캐시 아님), 중복된 `target/release/bundle` 설치 파일, `dist/`, `.playwright-mcp/`, 오래된 스크린샷·임시 로그를 정리한다. `target/debug`의 deps/build/.fingerprint/incremental, `target/release/deps/build/.fingerprint`, `node_modules`, Cargo/npm 캐시는 빌드 캐시이므로 유지한다.

## 검증 원칙

- UI 변경은 `npm run check`/`npm test` 통과만으로 끝내지 않는다. `npm run dev` 또는 빌드된 `dist`를 실제로 렌더링해 새 버튼·문구가 보이는지 확인한다.
- 실행 파일을 빌드/교체한 뒤에는 실제 실행 중인 바이너리를 확인한다. HKLM `Software\Cue`의 `App` 값과 `artifacts\cue.exe`의 시각·해시를 비교한다. 예전 바이너리를 보고 "기능이 없다"고 판단하지 말 것.
- "완료"라고 말하기 전에 실행한 명령과 결과(테스트 수, 빌드 경로)를 확인한다.

## 릴리스·검증

- **설치·제거는 사용자가 직접 한다.** 빌드한 설치 파일 경로만 알려주고, 에이전트가 실행해서 설치/업그레이드/삭제하지 않는다. `uninstall.exe`, `Cue_*_x64-setup.exe`, `taskkill`, `sc`, `schtasks`로 앱 상태를 바꾸지 않는다.
- 버전은 `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`(+ lockfile)을 함께 올리고 `docs/CHANGELOG.md`를 갱신한다. 현재 버전: **1.7.0**.
- 릴리즈 전 `scripts/release-check.ps1 -Remote`로 버전 파일·CHANGELOG·artifacts·latest.json·해시·서명과 GitHub 업로드본을 검사한다.
- **릴리스 주기**: 버그 하나를 고칠 때마다 릴리즈하지 않는다. 변경을 모아 두고 다음 중 하나를 채우면 릴리즈한다: P1 버그 2개 이상, P2 버그 5개 이상, 사용자 체감 기능 1개와 그 테스트·문서, 또는 2주 이상 누적. 보안 취약점·데이터 손실·앱 실행 불가 버그는 즉시 패치 릴리즈한다. 패치 릴리즈는 모아 둔 버그/보안 수정, 마이너는 기능, 메이저는 호환성 파괴 변경에 쓴다.
- 릴리스는 GitHub Actions 없이 수동으로 진행한다.
  1. `npm run check`, `npm test`, Rust 변경 시 `cargo test`.
  2. 서명 키 환경 변수를 설정하고 `npm run tauri build`.
  3. `artifacts/`에 설치 파일과 `cue.exe`를 복사하고 `SHA256.txt`를 갱신.
  4. `scripts/latest-json.ps1 -Version X.Y.Z -Setup <setup> -Signature <sig> -NotesFile <utf8-notes>`로 BOM 없는 `latest.json`을 생성한다. 스크립트가 `windows-x86_64.signature`와 GitHub release URL을 채운다.
  5. `gh release create vX.Y.Z --draft ...`로 setup, `.sig`, `latest.json`, `SHA256.txt`, `cue.exe`를 업로드한 뒤 `gh release edit vX.Y.Z --draft=false --latest`로 게시.
  6. `https://github.com/gguatit/cue/releases/latest/download/latest.json`이 200이고 version이 맞는지, UTF-8 BOM이 없는지 확인.
  7. 랜딩 `https://cue.neikos.kr/api/release`가 새 버전을 반환하는지 확인. 랜딩은 GitHub 최신 릴리즈를 자동 반영하므로 보통 재배포가 필요 없지만, `landing/src/release.ts`의 정적 폴백과 로케일 메타 설명도 새 버전에 맞춰 갱신하고 화면 변경이 있으면 `npm run build && npm run worker`로 재배포한다.
- 서명 키는 `%USERPROFILE%\.tauri\cue\cue.key`와 비밀번호 관리자에만 보관한다. 키를 분실하거나 교체하면 기존 사용자는 수동 설치해야 한다.
- 첫 업데이터 릴리스(0.1.2)는 0.1.0/0.1.1 사용자가 한 번 직접 설치해야 한다. 이후 버전은 설정 → 정보에서 자동으로 확인·설치할 수 있다.
- 빌드 산출물은 항상 `artifacts/`에 일반 이름(`Cue_<version>_x64-setup.exe`, `cue.exe`)으로 복사하고 `SHA256.txt`를 갱신한다. 임시 접미사(`-new` 등)를 쓰지 않는다.
- 새 버전 빌드와 해시 검증이 끝난 뒤에만 이전 버전 installer/exe를 삭제한다. 실패하면 이전 버전을 유지한다.
- 1.7.0 코드 검증: `npm run check`, `npm test`, `cargo test`. 서명 릴리스 빌드는 키를 설정한 뒤 `npm run tauri build`로 확인한다.
- 보호 탭 자동 갱신은 `src/lib/securityAutoRefresh.ts`에서 5분 캐시한다. 새로고침 버튼과 보호 복구는 강제 갱신을 사용한다.
- 빌드 캐시는 삭제하지 않는다: `src-tauri/target/debug`, `src-tauri/target/release/deps`, `build`, `.fingerprint`, `incremental`, `node_modules`, Cargo/npm 캐시.
- README의 시험 규정·제재 경고는 의도된 내용이므로 삭제하거나 약화하지 말 것.
- 워치독·관리자 모드·회의 감지·LED/밝기·언인스톨은 헤드리스로 검증 불가. 릴리스 전 수동으로 확인한다.
- NSIS는 perMachine, WebView2 offline installer, `windows/hooks.nsh`를 쓴다. 설치/제거 경로를 바꾸면 수동으로 확인한다.
- 리소스 최적화: 회의 감지 프로세스 스냅샷은 3초 캐시, 포그라운드 창은 매 poll·전체 창 열거는 2초 간격, 보호 탭의 Defender·보호 상태는 탭을 열 때 자동 조회(주기적 폴링 없음), WebView2 `BROWSER_ARGS`의 백그라운드 네트워킹 차단, guard는 실행 파일 이름으로 먼저 필터링, 캡처는 CatmullRom 리사이즈, 오버레이는 첫 표시 때 지연 생성하되 오버레이가 필요한 설정에서만 단축키 보조키 입력 시 prewarm한다. 오버레이/설정 탭(`DeveloperTab` 포함)은 지연 로드 청크로 분리되어 있다. 초기 번들에는 `react-dom/server`와 `motion`을 넣지 않는다(트레이는 `camouflageSvg.ts` 정적 SVG, 모션은 설정·오버레이 청크). 관리자 모드의 `watch_guard`는 5분마다 작업을 유지보수하고, 시작 시 보호 복구·업데이트 확인·회의 첫 폴링은 창 표시 뒤로 미룬다.
- 입력 훅과 트레이는 메인 스레드에서 60초마다 재등록·복구한다. 명령 스레드에서 `SetWindowsHookEx`를 호출하지 않는다. 캡처 보호는 fail-closed: `show_overlay`가 WDA 적용 실패 또는 affinity != 0x11을 확인하면 답변을 표시하지 않고 숨긴다.
- 테마: 설정 창은 iOS/Fluent 하이브리드 셸(`SettingsHome` 사이드바, `Group`/`Row`/`Switch`/`SegmentedControl`). `appearance.theme`은 dark/light/system이며 `src/lib/appearance.ts`가 `data-theme`, `color-scheme`, DWM 제목 표시줄 테마를 적용한다. `appearance.accent`가 `system`이면 `commands::system_accent`가 DWM 색을 읽고 `--color-accent*`를 적용한다. 오버레이·트레이는 항상 다크다.

## 알려진 함정

- `npm run dev`는 Tauri IPC가 없어 invoke가 `'network'`로 거부된다.
- `tauri.conf.json`의 `"windows": []`는 정상이다. 창을 추가하면 중복 생성된다.
- Windows 11 트레이 표시는 exe 전체 경로별로 저장된다. 관리자 모드 보호 복사본은 별도 경로라 `NotifyIconSettings`의 `IsPromoted`를 한 번 복사한다. 사용자가 숨기면 `CuePromoted` 마커로 재강제하지 않는다.
- 전역 키보드/마우스 훅은 다른 앱·Windows 단축키와 충돌할 수 있다. 답변 단축키가 modifier-only이고 패닉과 mods가 겹치면 패닉이 가려질 수 있다. `shortcut.click` 기본값(true)과 `shortcut.button`을 유지하고, 클릭 모드에서는 키보드 답변 발동을 끈다.
- OpenCode/Anthropic 네이티브 엔드포인트는 `temperature`를 거부한다.
- `cargo fmt`는 강제가 아니고 저장소가 rustfmt-clean이 아니다. 전체 포맷 금지.
- 서명 없는 빌드는 Defender가 `Behavior:Win32/Execution.A!ml`/`Behavior:Win32/Persistence.A!ml`로 오탐할 수 있다. 보호 탭의 "Defender 예외 추가"가 현재 exe 폴더·`C:\ProgramData\Cue`·`cue.exe`/`cue-guard.exe`를 예외 처리한다. 이미 격리됐으면 보호 기록에서 복원하거나 폴더를 수동 제외한 뒤 실행한다. 근본 해결은 코드 서명.
- main/overlay는 같은 `index.html`을 쓰고 label로 분기한다.
- guard/service 상태는 `C:\ProgramData\Cue`에 남는다. 언인스톨 훅의 정리를 깨지 말 것.
- 관리자 모드는 설치 위치와 무관하게 동작한다. 설치 프로그램이 `C:\ProgramData\Cue\cue.exe` 보호 복사본을 만들고, 그 복사본이 없거나 ProgramData ACL이 사용자 쓰기 가능하면 관리자 모드는 `admin_copy` 오류로 거부된다. 설치 프로그램을 다시 실행하거나 `C:\ProgramData\Cue`를 직접 정리하는 것은 사용자가 한다.
- 관리자 모드 수동 재실행에 `--background`를 붙이면 single-instance 콜백이 창을 띄우지 않는다. UAC 재실행 인자는 `--elevated`와 `--admin-check`만 사용한다.
- Program Files 설치와 ProgramData 보호 복사본의 버전이 갈라지면 자동 시작·관리자 모드가 옛 빌드를 실행할 수 있다. 0.5.7부터 `prepare_admin_copy`가 ProgramData 복사본과 예약 작업·서비스를 새 exe로 갱신한다. 이 경로를 다시 느슨하게 만들지 말 것.
- 업데이트는 perMachine NSIS라 UAC가 필요하고, WebView2 offline 포함 303MB(289MiB)를 받는다. `quiet`/currentUser로 바꾸면 UAC 없이 설치되지만 보호·설치 동작이 달라지므로 릴리스 검증 없이 바꾸지 말 것.
- Windows updater는 설치 직전 `%TEMP%\Cue-<version>-updater-*`에 303MB(289MiB) 설치 파일을 쓰고 종료한다. `updates::cleanup_temp_installers`가 시작 시 10분 지난 것만 정리한다.
- `latest.json`에 UTF-8 BOM이 있으면 updater가 JSON decode 오류로 실패한다. `scripts/latest-json.ps1`로 BOM 없이 생성한다.
- 시스템 프록시가 release 리다이렉트를 캐시하면 이전 `latest.json`을 계속 반환할 수 있다. updater 요청의 `Cache-Control`/`Pragma: no-cache`를 제거하지 말 것.
- GitHub Release가 draft/prerelease면 `/releases/latest/download/latest.json`이 404다. 정식 published 릴리스만 updater가 본다.
- 서명 키를 잃으면 `latest.json`을 서명할 수 없어 자동 업데이트가 영구히 끊긴다. 키 교체는 기존 사용자의 수동 설치를 의미한다.
- `admin-prepare.failed` 마커는 업데이트 중 관리자 보호 복사본 갱신 실패를 뜻한다. `main.rs`는 마커가 있으면 오래된 보호 복사본으로 재실행하지 않고, 보호 탭의 보호 복구가 `setAdminMode(true)`로 복구한다.

## 보고 형식

- 계획·작업 목록·비교는 표로 제시한다.
