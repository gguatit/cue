# 공급자 호환성

Cue는 아래 API 형식을 공급자별 분기(`api_for`, `build_body`, `extract_usage`, `stream_delta` 등)와 공통 요청 함수로 처리합니다. 실제 모델 지원 여부는 공급자와 모델에 따라 다릅니다.

| 공급자 | 프로토콜 | 기본 주소 | 인증 | 비전 | 스트리밍 | 비고 |
|---|---|---|---|---|---|---|
| OpenCode Zen | 모델명 기반 네이티브 라우팅(Chat/Anthropic/Google/Responses) | 고정 | Bearer (+ Anthropic 라우팅 시 `anthropic-version`) | 모델에 따름 | 서술형 지원 | `api_for`가 모델명으로 라우팅하고 `protocol_candidates`가 후보 프로토콜을 순차 시도. OpenCode 플랜 제한 |
| OpenCode Go | 모델명 기반 네이티브 라우팅(Chat/Anthropic/Google/Responses) | 고정 | Bearer (+ Anthropic 라우팅 시 `anthropic-version`) | 모델에 따름 | 서술형 지원 | `api_for`가 모델명으로 라우팅(`claude-`/`qwen3.`/`minimax-m3`→Anthropic, `gemini-`→Google, `gpt-`/`grok-`/`muse-`→Responses, 그 외 Chat). `x-opencode-session`/`user-agent` 헤더 추가, 후보 프로토콜 순차 시도 |
| OpenAI | OpenAI Chat | 고정 | Bearer | 모델에 따름 | 서술형 지원 | 공식 엔드포인트만. 내장 OpenAI 프리셋은 항상 Chat(Responses는 OpenCode 계열 모델 또는 Custom 오버라이드에서만 사용) |
| Google | OpenAI Chat (OpenAI 호환 경로) | 고정 (`.../v1beta/openai`) | Bearer | 모델에 따름 | 서술형 지원 | 내장 프리셋은 Chat(`/chat/completions`) 사용. 모델 목록만 네이티브 `/v1beta/models` |
| Anthropic | OpenAI Chat (OpenAI 호환 경로) | 고정 | `x-api-key` + `anthropic-version: 2023-06-01` | 모델에 따름 | 서술형 지원 | 내장 프리셋은 Chat 본문(`temperature: 0`)과 Anthropic 헤더 사용. 네이티브 Messages 경로/본문은 OpenCode 게이트웨이의 Anthropic 라우팅 또는 Custom 프로토콜 오버라이드에서 사용 |
| Custom | OpenAI Chat(`auto`) / 프로토콜 오버라이드 | 사용자 입력 | Bearer 또는 없음(루프백) | 모델에 따름 | 서술형 지원 | HTTPS/루프백만. `auto` 기본은 Chat, Custom만 `chat`/`responses`/`anthropic`/`google` 선택 가능 |
| Ollama | OpenAI Chat | http://127.0.0.1:11434/v1 | 없음 | 모델에 따름 | 서술형 지원 | base64 이미지 |
| LM Studio | OpenAI Chat | http://127.0.0.1:1234/v1 | 없음 | 모델에 따름 | 서술형 지원 | 비전 모델 필요 |

## Developer 프로토콜 오버라이드

Developer 탭의 프로토콜 오버라이드(`auto | chat | responses | anthropic | google`)는 **Custom 주 프로필과 Custom 대체 프로필에만** 적용됩니다. 내장 프리셋은 `auto`만 허용하며 다른 값을 지정하면 `config` 오류로 거부됩니다. 모델 목록 요청(`list_models`)은 오버라이드를 무시하고 기존 `/models` 요청을 유지합니다.

| 오버라이드 | Custom 직접 경로 | 헤더/인증 | 스트리밍 | 비고 |
|---|---|---|---|---|
| `auto` | Custom은 Chat (`{base}/chat/completions`), 내장 프리셋은 `api_for` 라우팅(OpenCode/Go는 모델별, 나머지는 Chat) | 프리셋별 | 서술형·자유 모드 | 기본값. 내장 프리셋은 공식 게이트웨이/엔드포인트 경로 유지 |
| `chat` | `{base}/chat/completions` | 키 있을 때 `Authorization: Bearer` | `stream: true` | Chat 본문은 `temperature: 0` 포함. 공식 OpenAI 프리셋만 `stream_options.include_usage` 추가 |
| `responses` | `{base}/responses` | 키 있을 때 `Authorization: Bearer` | `stream: true` | 네이티브 본문이라 `temperature` 미전송 |
| `anthropic` | `{base}/messages` | 키 있을 때 `x-api-key`, 항상 `anthropic-version: 2023-06-01` | `stream: true` | 빈 루프백 키여도 `anthropic-version`은 전송, `temperature` 미전송 |
| `google` | `{base}/models/{model}:generateContent` | 키 있을 때 `x-goog-api-key` | `:streamGenerateContent` + `alt=sse` | 모델 세그먼트는 `%`, `/`, `?`, `#`, `:`, 공백 등을 퍼센트 인코딩하고 기본 쿼리는 보존. `temperature` 미전송 |

- `endpoint_for`/`endpoint_for_stream`/`request_headers`/`api_headers`가 실제 요청과 미리보기·트레이스에 함께 사용됩니다.
- `validate_base_url`, `validate_local_only`, `key_may_be_empty`(Custom 루프백만 빈 키 허용), 리다이렉트 미추적, `merge_extra` 예약 필드(`temperature`, `model`, `messages`, `input`, `contents`, `stream`, `stream_options`) 규칙은 오버라이드로 변경되지 않습니다.
- 연결 테스트(`test_connection`)는 유효한 Custom 프로토콜 오버라이드를 따르며, 내장 프리셋의 공식 엔드포인트·경로는 바뀌지 않습니다.

## 확인 기준

- 비전: 이미지 입력을 받는 모델만 사용합니다.
- 스트리밍: 서술형·자유 모드에서만 사용합니다.
- 토큰: 공급자가 usage를 반환하지 않으면 UI에 —로 표시합니다.
- 로컬 AI: 모의 OpenAI 호환 테스트로 모델 목록·비전 Chat·SSE·404를 검증합니다. 실제 모델 품질은 별도 확인이 필요합니다.
- 로컬 전용: `privacy.localOnly`가 켜지면 Custom 루프백 외 모든 공급자·연결 테스트·모델 목록 요청이 `local_only`로 차단됩니다.
- 대체 프로필: 주 공급자 실패 시 `provider.fallbackProfile`로 1회 시도하며, 로컬 전용 모드에서는 루프백 대체 프로필만 허용합니다.
