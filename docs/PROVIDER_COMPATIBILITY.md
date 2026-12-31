# 공급자 호환성

Cue는 아래 API 형식을 공급자별 분기(`api_for`, `build_body`, `extract_usage`, `stream_delta` 등)와 공통 요청 함수로 처리합니다. 실제 모델 지원 여부는 공급자와 모델에 따라 다릅니다.

| 공급자 | 프로토콜 | 기본 주소 | 인증 | 비전 | 스트리밍 | 비고 |
|---|---|---|---|---|---|---|
| OpenCode Zen | Chat/Anthropic/Google/Responses | 고정 | Bearer | 모델에 따름 | 서술형 지원 | OpenCode 플랜 제한 |
| OpenCode Go | Chat/Anthropic/Google/Responses | 고정 | Bearer | 모델에 따름 | 서술형 지원 | 모델별 라우팅 |
| OpenAI | Chat/Responses | 고정 | Bearer | 모델에 따름 | 서술형 지원 | 공식 엔드포인트만 |
| Google | Gemini generateContent | 고정 | API 키 | 모델에 따름 | 서술형 지원 | 네이티브 형식 |
| Anthropic | Messages | 고정 | x-api-key | 모델에 따름 | 서술형 지원 | temperature 미전송 |
| Custom | OpenAI Chat | 사용자 입력 | Bearer 또는 없음 | 모델에 따름 | 서술형 지원 | HTTPS/루프백만 |
| Ollama | OpenAI Chat | http://127.0.0.1:11434/v1 | 없음 | 모델에 따름 | 서술형 지원 | base64 이미지 |
| LM Studio | OpenAI Chat | http://127.0.0.1:1234/v1 | 없음 | 모델에 따름 | 서술형 지원 | 비전 모델 필요 |

## 확인 기준

- 비전: 이미지 입력을 받는 모델만 사용합니다.
- 스트리밍: 서술형·자유 모드에서만 사용합니다.
- 토큰: 공급자가 usage를 반환하지 않으면 UI에 —로 표시합니다.
- 로컬 AI: 모의 OpenAI 호환 테스트로 모델 목록·비전 Chat·SSE·404를 검증합니다. 실제 모델 품질은 별도 확인이 필요합니다.
- 로컬 전용: `privacy.localOnly`가 켜지면 Custom 루프백 외 모든 공급자·연결 테스트·모델 목록 요청이 `local_only`로 차단됩니다.
- 대체 프로필: 주 공급자 실패 시 `provider.fallbackProfile`로 1회 시도하며, 로컬 전용 모드에서는 루프백 대체 프로필만 허용합니다.
