# 15회차 작성자 검증 기록

검증일: 2026-12-14 (KST)  
환경: Windows NT 10.0.26300.0, Node.js v22.14.0, npm 10.9.2

기준 Git HEAD는 `ead27b5`이다. 아래 9개 파일은 `git ls-files --others --exclude-standard`로 확인한 **미추적 파일**이다. 첫 작업은 `playwright.config.ts`와 `tests/e2e/records.spec.ts`, 두 번째 작업은 `.dockerignore`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `scripts/build.mjs`, `.github/workflows/check.yml`, `README.md`이다. 어느 작업에도 실제 커밋 해시가 없다. 본문에 제안한 메시지는 학생이 검증 뒤 사용할 메시지다.

| 확인 항목                    | 실제 결과                                                           |
| ---------------------------- | ------------------------------------------------------------------- |
| 미추적 파일 목록             | 첫 작업 2개, 두 번째 작업 7개 확인. 기존 추적 파일의 수정·삭제 없음 |
| 본문 파일 전체 코드 블록     | 9개 모두 2026-12-14 작업 트리 원문과 일치                           |
| `npx playwright test --list` | 1개 파일·Chromium 4개 사례 수집, 종료 코드 0                        |
| `npm run format:check`       | 현재 HEAD와 미추적 파일을 포함한 작업 트리에서 종료 코드 0          |
| `npm run typecheck`          | 현재 작업 트리에서 종료 코드 0                                      |
| `npm run lint`               | 현재 작업 트리에서 종료 코드 0                                      |

`npx playwright test --list`는 9개 파일이 모두 있는 현재 작업 트리에서 테스트를 **수집**했을 뿐, 첫 작업만 분리한 검증은 아니다. Chromium을 열거나 `webServer`를 시작하지 않았다. 첫 작업만 있는 상태에서는 `playwright.config.ts`가 호출하는 `npm run build`의 대상 `scripts/build.mjs`가 없다. 따라서 첫 작업의 E2E 실행을 성공으로 기록하지 않는다.

`npm run check`, `npx playwright install chromium`, `npm run test:e2e`와 Docker 빌드·Compose 실행은 작성자 환경에서 수행하지 않았다. 위 정적 검사도 권장 Node.js 24가 아닌 Node.js 22에서 실행했다. 전체 빌드·E2E·GitHub Actions의 종료 코드나 통과 건수는 확인되지 않았다. 학생 본문의 결과는 실행 **예상 결과**이다. Compose 파일에는 PostgreSQL 서비스만 있으며 앱 서비스는 없다. PDF는 만들지 않았다.
