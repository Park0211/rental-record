# 03회차 작성자 검증 기록

검증일: 2026-12-14 (KST)  
환경: Windows NT 10.0.26300.0, Node.js v22.14.0, npm 10.9.2

| 확인 항목                                                              | 실제 결과                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `git show --format= --check 2cc5f41`과 `d45e0a7`                       | 각각 종료 코드 0                                                                                                                                                                                                                                  |
| 첫 커밋 파일 경계                                                      | `db/migrations/001_initial.sql` 추가, 수정·삭제 없음                                                                                                                                                                                              |
| 두 번째 커밋 파일 경계                                                 | `apps/api/src/config.ts`, `apps/api/src/db.ts`, `apps/api/src/storage.ts`, `scripts/migrate.ts` 추가, `tests/contracts.test.ts` 수정, 삭제 없음                                                                                                   |
| 학습 자료의 코드 블록                                                  | SQL 3개를 합치면 159줄 원문과 일치. DB 블록 3개를 합치면 115줄 원문과 일치. 설정·저장소·실행 스크립트와 테스트 변경도 해당 커밋과 일치                                                                                                            |
| 현재 HEAD와 기준 커밋의 관련 코드                                      | SQL, 설정, DB, 저장소, 마이그레이션 명령, 계약 테스트, 루트 `package.json`의 내용이 `d45e0a7` 이후 바뀌지 않음                                                                                                                                    |
| 기본 demo 마이그레이션 두 번                                           | 임시 `DATA_DIR`에서 두 명령 모두 `Database migrations applied.` 출력, 각각 종료 코드 0. 임시 DB 디렉터리가 생성됐고 검증 뒤 제거함                                                                                                                |
| PowerShell에서 `APP_MODE`를 `invalid`로 설정한 뒤 `npm run db:migrate` | `APP_MODE must be demo or supabase.` 오류, 내부 npm 명령 종료 코드 1                                                                                                                                                                              |
| 계약 테스트                                                            | `npx vitest run tests/contracts.test.ts`는 읽기 전용 작업환경의 Vite 임시 파일 쓰기 거부로 종료 코드 1. `npx vitest run tests/contracts.test.ts --configLoader runner --cache false --fsModuleCache false`는 1개 파일·12개 사례 통과, 종료 코드 0 |

실행 명령은 실제 Git HEAD에서 수행했다. 위에 열거한 관련 코드가 기준 커밋과 같음을 확인했지만, 기준 커밋을 별도 체크아웃한 결과는 아니다. Node.js 22에서의 결과이므로 가이드가 요구하는 Node.js 24의 검증 결과로 옮겨 적지 않는다. 학생에게는 Node.js 24의 일반 명령과 예상 결과를 제시했다.

기준 커밋만 분리한 환경에서 `npm run typecheck`는 실행하지 않았다. 타입 검사의 성공을 실제 결과로 기록하지 않는다. 브라우저 화면은 이 시점에 없고 PDF도 만들지 않았다.
