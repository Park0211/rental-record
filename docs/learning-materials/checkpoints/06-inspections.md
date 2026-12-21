# 06회차 작성자 검증 기록

검증일: 2026-12-14 (KST)  
환경: Windows NT 10.0.26300.0, Node.js v22.14.0, npm 10.9.2

| 확인 항목                                                                     | 실제 결과                                                           |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `git show --format=fuller --stat 5154b91`, 부모 대비 `git diff --name-status` | `apps/api/src/services/inspections.ts` 한 파일 추가. 수정·삭제 없음 |
| `git show --format= --check 5154b91`                                          | 종료 코드 0                                                         |
| 학습 자료의 TypeScript 코드 블록 5개                                          | 순서대로 이으면 기준 커밋의 `inspections.ts` 412줄과 정확히 일치    |
| 기준 커밋과 현재 HEAD의 `inspections.ts`                                      | 내용이 동일함 (`git diff --quiet` 종료 코드 0)                      |
| 기준 커밋의 테스트 파일                                                       | `tests/contracts.test.ts`만 있음. 점검 서비스 전용 테스트는 없음    |
| `npx tsc --noEmit -p apps/api/tsconfig.json`                                  | 현재 HEAD에서 종료 코드 0, 출력 없음                                |
| `npx eslint apps/api/src/services/inspections.ts`                             | 현재 HEAD에서 종료 코드 0, 출력 없음                                |
| 계약 테스트                                                                   | 현재 HEAD에서 1개 파일·12개 사례 통과, 종료 코드 0                  |
| Markdown `npx prettier --check --embedded-language-formatting=off`            | 종료 코드 0                                                         |

타입 검사·ESLint·계약 테스트는 **현재 HEAD**에서 실행했다. 이 회차의 `inspections.ts`와 계약 테스트 파일은 기준 커밋 이후 바뀌지 않았지만, HEAD에는 뒤 회차의 코드가 더 들어 있다. 기준 커밋을 별도 체크아웃해 실행한 결과로 옮겨 적지 않는다. 로컬 Node.js 22의 결과이며 학생용 Node.js 24 예상 결과와 구분한다. 계약 테스트는 공유 함수의 회귀 검사이며 점검 서비스의 DB 동작 검사는 아니다.

작성자 환경에서는 `npx vitest run tests/contracts.test.ts --configLoader runner --cache false --fsModuleCache false`로 실행했다. 이는 학생 실습에 적은 기본 Vitest 명령과 옵션이 다르므로 구분해 기록한다.

트랜잭션 안의 `FOR UPDATE` 동작은 [PostgreSQL 잠금 문서](https://www.postgresql.org/docs/current/explicit-locking.html), JSONB 저장은 [JSON 타입 문서](https://www.postgresql.org/docs/current/datatype-json.html), `BEFORE UPDATE` 트리거는 [트리거 동작 문서](https://www.postgresql.org/docs/current/trigger-definition.html)에서 확인했다. 이 프로젝트의 보고서 행·제약·트리거와 함수 호출 순서는 기준 커밋의 SQL·TypeScript 코드로 확인했다.

이 회차에는 서비스를 실제 DB에서 호출하거나 HTTP 요청으로 검증하지 않았다. 완료 요청의 재시도, 보고서 버전 증가, 퇴거 기준선 고정은 코드에서 판단한 예상 경로이다. 공개 라우트와 API 통합 테스트는 뒤 회차에 추가된다. `templates/editorial-review.md` 기준으로 파일 경계, 원문 코드, 실습 작성 순서, 예상 결과와 실제 결과의 구분, 문체를 점검했다. PDF는 만들지 않았다.
