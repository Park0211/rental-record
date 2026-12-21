# 05회차 작성자 검증 기록

검증일: 2026-12-14 (KST)  
환경: Windows NT 10.0.26300.0, Node.js v22.14.0, npm 10.9.2

| 확인 항목                                                                     | 실제 결과                                                            |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `git show --format=fuller --stat 4efa842`, 부모 대비 `git diff --name-status` | `apps/api/src/services/stays.ts` 한 파일 추가. 수정·삭제 없음        |
| `git show --format= --check 4efa842`                                          | 종료 코드 0                                                          |
| 학습 자료의 TypeScript 코드 블록 4개                                          | 네 블록을 순서대로 이으면 기준 커밋의 `stays.ts` 417줄과 정확히 일치 |
| 기준 커밋과 현재 HEAD의 `stays.ts`                                            | 내용이 동일함 (`git diff --quiet` 종료 코드 0)                       |
| `npx tsc --noEmit -p apps/api/tsconfig.json`                                  | 현재 HEAD에서 종료 코드 0, 출력 없음                                 |
| `npx eslint apps/api/src/services/stays.ts`                                   | 현재 HEAD에서 종료 코드 0, 출력 없음                                 |
| 기준 커밋의 테스트 파일                                                       | `tests/contracts.test.ts`만 있음. `stays.ts` 전용 테스트는 없음      |
| Markdown `npx prettier --check --embedded-language-formatting=off`            | 종료 코드 0                                                          |

타입 검사와 ESLint는 **현재 HEAD**에서 실행했다. 이 회차의 `stays.ts`는 기준 커밋 이후 바뀌지 않았지만, HEAD에는 뒤 회차의 코드가 더 들어 있다. 이 결과를 기준 커밋만 분리한 실행 결과로 옮겨 적지 않는다. 로컬 Node.js 22의 결과이며, 학생용 Node.js 24 예상 결과와도 구분한다.

Zod `.partial()`의 의미는 [공식 스키마 API](https://zod.dev/api), SQL 값 자리표시자는 [node-postgres 쿼리 문서](https://node-postgres.com/features/queries), `async`·`await` 문법은 [TypeScript 공식 설명](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-1-7.html)에서 확인했다. 프로젝트의 함수 호출 순서와 SQL은 해당 커밋 코드에서 확인했다.

이 회차에는 서비스를 실제 DB에서 호출하거나 HTTP 요청으로 검증하지 않았다. 공개 라우트와 API 통합 테스트는 뒤 회차에 추가된다. `templates/editorial-review.md` 기준으로 파일 경계, 원문 코드, 실습 작성 순서, 예상 결과와 실제 결과의 구분, 문체를 점검했다. PDF는 만들지 않았다.
