# Cue Test Lab

Cue 기능 테스트용 사이트입니다. Cloudflare Worker 정적 자산으로 `https://cue-lab.neikos.kr`에 배포합니다.

라이선스: PolyForm Noncommercial 1.0.0(비상업·판매 금지). 이전 버전은 MIT License입니다.

- 문제 풀이·채점·정답 API 없음
- 174개 테스트 문제, 과목·주제·유형·난이도 필터
- Cue 테스트 화면: 글자 크기, 워터마크 4단계, 전체 화면, 크린 모드
- 범용 프롬프트 라이브러리: `/prompts/cue-prompts.md`
- 서버·계정·API·정적 API 없음

## 개발

```bash
npm install
npm run dev
npm run build
npm run deploy
```

## 배포

Cloudflare Worker static assets로 `cue-lab.neikos.kr`에 배포합니다. `wrangler.jsonc`의 `assets.directory`는 `./dist`입니다. 소개·다운로드 랜딩은 `../landing`의 별도 Worker(`cue-landing`, `https://cue.neikos.kr`)입니다.

## 문제 데이터

`src/data/questions.ts`에 174문제를 사용합니다. 정답 필드는 포함하지 않습니다.
