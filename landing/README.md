# Cue Landing

Cue 소개·다운로드 랜딩 페이지입니다. Cloudflare Worker 정적 자산으로 `https://cue.neikos.kr`에 배포합니다.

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
