# 04회차 작성자 검증 기록

검증일: 2026-12-14 (KST)  
환경: Windows NT 10.0.26300.0, Node.js v22.14.0, npm 10.9.2

| 확인 항목                                                                     | 실제 결과                                                                                              |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `git show --format=fuller --stat a508720`, 부모 대비 `git diff --name-status` | `errors.ts`, `services/validation.ts`, `services/rows.ts` 3개 추가. 수정·삭제 없음                     |
| `git show --format= --check a508720`                                          | 종료 코드 0                                                                                            |
| 학습 자료의 TypeScript 코드 블록 5개                                          | 기준 커밋의 세 파일과 각 블록의 내용이 정확히 일치. `rows.ts`의 세 블록은 원문 순서와 빈 줄을 복원한다 |
| 기준 커밋과 현재 HEAD의 세 파일                                               | 내용이 동일함 (`git diff --quiet` 종료 코드 0)                                                         |
| `npx tsc --noEmit -p apps/api/tsconfig.json`                                  | 현재 HEAD에서 종료 코드 0, 출력 없음                                                                   |
| `new Date('invalid').toISOString()` 확인                                      | Node.js 22에서 `RangeError` 확인, 명령 종료 코드 0                                                     |
| Markdown `npx prettier --check --embedded-language-formatting=off`            | 종료 코드 0                                                                                            |

타입 검사는 **현재 HEAD**에서 실행했다. 이 회차에서 다룬 세 파일은 기준 커밋 이후 바뀌지 않았지만, HEAD에는 뒤 회차의 API 코드가 더 들어 있다. 따라서 이 결과를 기준 커밋만 분리해 검사한 결과라고 쓰지 않는다. 로컬 Node.js 22의 결과이며, 학생 실습의 Node.js 24 예상 결과와 구분한다.

Zod의 `safeParse`, `.nullable()`, `.optional()`, `.transform()`, `.pipe()`는 [공식 기본 사용법](https://zod.dev/basics)과 [스키마 API](https://zod.dev/api)에서 확인했다. 이 커밋에 있는 `.strict()`는 [Zod 4 변경 기록](https://zod.dev/v4/changelog)에서 계속 지원되는 기존 메서드임을 확인했다.

이 커밋에는 새 테스트 파일과 HTTP 라우트가 없다. 입력 실패·소유권 실패·응답 JSON을 실제 요청으로 검증하지 않았다. 저장 행의 날짜 변환도 이 회차에서 실행하지 않았다. `templates/editorial-review.md` 기준으로 파일 경계, 원문 코드, 실습 작성 순서, 예상 결과와 실제 결과의 구분, 문체를 점검했다. PDF는 만들지 않았다.
