# Cue Landing

Cue 소개·다운로드 랜딩 페이지입니다. Cloudflare Worker 정적 자산으로 `https://cue.neikos.kr`에 배포합니다.

라이선스: PolyForm Noncommercial 1.0.0(비상업·판매 금지). 이전 버전은 MIT License입니다.

- `/`: Cue 소개·다운로드 랜딩
- `/privacy`, `/terms`, `/legal`: 개인정보·이용약관·법적 위험 안내
- 테스트 사이트는 별도 Worker `cue-test-lab`의 `https://cue-lab.neikos.kr`입니다.

## 개발

```bash
npm install
npm run dev
npm run build
npm run deploy
```

## 배포

Cloudflare Worker static assets로 `cue.neikos.kr`에 배포합니다. `wrangler.jsonc`의 `assets.directory`는 `./dist`입니다.

- 빌드: `npm run build`
- 자체 포함 Worker 생성(배포용): `npm run worker` → OS 임시 폴더의 `opencode/cue-landing-worker.b64`
- `wrangler` 로그인이 되어 있으면 `npm run deploy`
- 로그인이 안 되어 있으면 생성한 Worker를 Cloudflare MCP `workers_legacy_scripts_update`로 업로드

## 자동 버전 반영

Worker의 `/api/release`가 GitHub Releases의 최신 `latest.json`·`SHA256.txt`·설치 파일 크기를 읽어 캐시합니다. 랜딩은 페이지 로드 시 이 API를 호출해 버전·다운로드 URL·파일명·크기·SHA256을 자동으로 바꿉니다. GitHub가 잠시 응답하지 않을 때를 대비해 `src/release.ts`의 `FALLBACK_RELEASE`와 각 로케일의 메타 설명도 릴리즈 버전에 맞춰 둡니다.
