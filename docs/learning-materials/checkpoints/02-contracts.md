# 02회차 작성자 검증 기록

검증일: 2026-12-14 (KST)  
환경: Windows NT 10.0.26300.0, Node.js v22.14.0, npm 10.9.2

| 확인 항목                              | 실제 결과                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------- |
| `git show --format= --check d538992`   | 종료 코드 0                                                                       |
| 부모 `f73d9d5` 대비 파일 목록          | `packages/contracts/src/index.ts`, `tests/contracts.test.ts` 추가. 수정·삭제 없음 |
| 학습 자료의 `index.ts` 코드 블록 네 개 | 순서대로 결합한 내용이 `d538992`의 363줄 원문과 일치                              |
| 학습 자료의 테스트 코드 블록           | `d538992`의 `tests/contracts.test.ts` 42줄 원문과 일치                            |
| 이후 커밋과 계약 소스 비교             | 현재 HEAD의 `packages/contracts/src/index.ts`는 `d538992`와 내용이 같음           |

학생에게 안내한 `npx vitest run tests/contracts.test.ts`와 `npx tsc --noEmit -p tsconfig.tests.json`은 **이 환경에서 실행하지 않았다**. 프로젝트의 `package.json`은 Node.js 24를 요구하지만 로컬은 Node.js 22이다. 과거 커밋을 임시 복사본으로 분리해 실행하려 했으나 기존 `node_modules`를 연결할 권한이 없어 테스트 프로세스에 도달하지 못했다. 따라서 9개 사례 통과와 타입 검사 성공은 학생이 Node.js 24에서 확인할 **예상 결과**로만 적었다.

화면 파일은 이 커밋에 없으므로 브라우저 검사는 대상이 아니다. PDF는 만들지 않았다.
