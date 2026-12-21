# Rental Record를 처음부터 다시 만들기: 실제 커밋 22개와 작성 단계 64개

이 가이드는 완성된 프로젝트를 사람이 실제로 개발했을 법한 이력으로 다시 구성한다.

- **기능 단위 커밋 22개**를 실제 Git 이력으로 사용한다.
- **작성용 diff 64개**는 한 커밋 안에서 함수와 파일을 어떤 순서로 작성할지 더 잘게 보고 싶을 때만 사용한다.
- 정해진 체크포인트마다 멈춰 자동 테스트를 실행하고 실제 화면도 확인한다.

> 이 가이드의 설명은 한국어로 작성한다. 프로젝트 소스, 화면 문구, commit subject, patch 내부 문서는 영어를 유지한다.

## 어디서 시작할까?

| 하고 싶은 일                  | 볼 자료                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| 현실적인 Git 이력을 따라가기  | [22개 커밋 순서](commit-series), [`commits` 디렉터리](commits)     |
| 권장 commit subject 복사하기  | [recommended-commit-messages.txt](recommended-commit-messages.txt) |
| 중간 테스트와 화면 확인하기   | [TEST_CHECKPOINTS.md](TEST_CHECKPOINTS.md)                         |
| 더 작은 작성 순서로 따라가기  | [64개 작성 순서](series), [`patches` 디렉터리](patches)            |
| 생성에 사용한 메타데이터 보기 | [commit-plan.json](commit-plan.json), [steps.json](steps.json)     |

두 이력은 모두 이 학습용 디렉터리를 제외하면 같은 최종 애플리케이션 소스로 끝난다.

## diff에 포함되는 것

patch에는 실제 대상 저장소에서 Git으로 추적할 파일만 들어간다.

- 애플리케이션 source와 database migration
- unit, integration, E2E test
- build, lint, format, CI configuration
- dependency lockfile과 빈 값만 제공하는 `.env.example`
- 영어 프로젝트 README, specification, setup, testing, code guide

다음 항목은 최종 결과뿐 아니라 중간 patch에도 들어갈 수 없다.

- `node_modules`, `dist`, `.data`, `coverage`
- `test-results`, `playwright-report`, `evidence`와 screenshot
- `.env`, `.env.local`, log, temporary file, editor backup
- 실제 token, private key, credential
- 특정 사용자의 `C:\Users\...`, `/Users/...`, `/home/...` 경로
- 이 학습 가이드를 생성하기 위한 `docs/build-from-scratch` 내부 도구

`.env.example`에는 key 이름만 있고 실제 값은 비워 둔다. 검증 script는 모든 patch의 변경 경로와 추가된 줄을 검사하고, 마지막 Git 추적 파일 목록이 학습 도구 내부의 `expected-tree.sha256`과 정확히 일치하는지도 확인한다. 이 checksum은 대상 프로젝트에 포함되지 않는다. 따라서 금지 파일을 중간에 추가했다가 뒤 커밋에서 지우는 방식도 통과하지 못한다.

## 전체 커밋 흐름

| 구간                |  커밋 | 이 구간에서 완성되는 것                          | 멈춰서 확인할 것                      |
| ------------------- | ----: | ------------------------------------------------ | ------------------------------------- |
| 제품 정의와 기반    | 01–05 | 명세, workspace, 공통 규칙, schema, adapter      | 계약 테스트, migration 재실행         |
| API 구현            | 06–12 | record, inspection, photo, report, 인증, Express | health, login, 인증 요청              |
| API 검증            | 13–14 | 소유권, 동시 수정, photo, 공유, cleanup 테스트   | `npm test`                            |
| 실행 가능한 웹 골격 |    15 | landing과 인증 화면                              | desktop, mobile, keyboard, 200% zoom  |
| 임대 기록 관리      |    16 | 목록, 생성, 상세, setup 화면                     | 두 사용자 격리, 새로고침 후 유지      |
| 점검 작업 공간      |    17 | 상태, 메모, 사진, 검토                           | 저장 실패 복구, 두 탭 충돌, 좁은 화면 |
| 보고서              |    18 | version, 비교, 공유, 인쇄                        | 비공개 창, 링크 취소, 인쇄 미리보기   |
| 전달 준비           | 19–22 | E2E, build, Docker, CI, 문서                     | production 실행과 최종 검증           |

## 새 프로젝트를 만드는 방법

Git과 Node.js 24를 설치한다. 이 저장소는 Node engine 버전을 강제하므로 다른 major 버전으로 시작하지 않는 편이 좋다.

Windows PowerShell:

```powershell
node --version
git --version

$target = 'D:\TUtor\rental-record-learning'
$tutorial = 'D:\TUtor\rental-record-original\docs\build-from-scratch'

New-Item -ItemType Directory -Path $target
git -C $target init
git -C $target config user.name 'Your Name'
git -C $target config user.email 'you@example.com'
git -C $target config core.autocrlf false
Set-Location $target
```

macOS 또는 Linux:

```bash
mkdir rental-record-learning
cd rental-record-learning
git init
git config user.name "Your Name"
git config user.email "you@example.com"
git config core.autocrlf false
```

여기서 `core.autocrlf false`를 지정하는 이유는 제공된 patch가 줄바꿈 차이 때문에 불필요하게 실패하는 일을 줄이기 위해서다.

## 사람이 따라갈 때의 권장 방식

실제 커밋 하나를 진행할 때마다 다음 순서로 작업한다.

1. [commit-series](commit-series)에서 다음 patch 파일명을 찾는다.
2. patch의 제목, 변경 파일 목록, 전체 변경 방향만 먼저 읽는다.
3. patch를 닫고 같은 결과를 직접 구현한다.
4. 구현한 뒤 patch를 다시 열어 빠뜨린 제약과 실패 처리를 확인한다.
5. [TEST_CHECKPOINTS.md](TEST_CHECKPOINTS.md)의 해당 구간을 실행한다.
6. `git diff`를 직접 검토하고 변경을 stage한 뒤 표에 적힌 subject로 커밋한다.

```powershell
git status --short
git diff
git add .
git commit -m "feat(inspections): add the room-by-room workspace"
```

commit subject 형식은 `type(scope): outcome`이다. 파일명이나 단계 번호가 아니라, 리뷰할 수 있는 하나의 결과를 설명한다. 실제 사람의 작업이라면 파일마다 커밋하기보다 함께 동작하고 함께 되돌릴 변경을 한 커밋으로 묶는 편이 자연스럽다.

## 권장 실제 커밋 22개

번호를 누르면 해당 커밋의 전체 patch를 바로 열 수 있다. commit subject는 실제 이력에 그대로 사용할 수 있도록 영어로 유지했다.

|                                                                             # | 리뷰 가능한 결과                                    | Commit subject                                           | 이 시점의 검증           |
| ----------------------------------------------------------------------------: | --------------------------------------------------- | -------------------------------------------------------- | ------------------------ |
|                    [01](commits/0001-docs-define-the-rental-record-MVP.patch) | 제품 범위, 사용자 흐름, 구조, 완료 조건 정의        | `docs: define the rental record MVP`                     | 명세 검토                |
|             [02](commits/0002-chore-bootstrap-the-TypeScript-workspace.patch) | npm workspace와 개발 도구 구성                      | `chore: bootstrap the TypeScript workspace`              | `npm ci`                 |
|            [03](commits/0003-feat-contracts-define-rental-record-rules.patch) | 공통 타입, validation, helper, unit test            | `feat(contracts): define rental record rules`            | 계약 테스트              |
|                 [04](commits/0004-feat-db-add-the-rental-record-schema.patch) | 업무 테이블, 제약, index, 불변 보고서 기반          | `feat(db): add the rental record schema`                 | SQL 검토                 |
| [05](commits/0005-feat-runtime-add-database-and-photo-storage-adapters.patch) | 설정, PGlite/PostgreSQL, private storage, migration | `feat(runtime): add database and photo storage adapters` | migration 두 번 실행     |
|       [06](commits/0006-feat-api-add-validation-errors-and-row-mapping.patch) | 공통 API validation, error, row 변환                | `feat(api): add validation errors and row mapping`       | API typecheck            |
|  [07](commits/0007-feat-stays-manage-records-rooms-and-checklist-items.patch) | record CRUD와 checklist 구조                        | `feat(stays): manage records rooms and checklist items`  | service 검토             |
|  [08](commits/0008-feat-inspections-add-report-versioning-and-move-out.patch) | draft 수정, 불변 완료본, move-out 기준선            | `feat(inspections): add report versioning and move-out`  | transaction 검토         |
|                [09](commits/0009-feat-photos-add-private-image-uploads.patch) | 이미지 검증, 변환, private read, 재시도 상태        | `feat(photos): add private image uploads`                | 실패 상태 검토           |
|          [10](commits/0010-feat-reports-add-sharing-and-record-cleanup.patch) | report 조회, 공유, 삭제, cleanup                    | `feat(reports): add sharing and record cleanup`          | 권한 검토                |
|             [11](commits/0011-feat-auth-add-demo-and-Supabase-sessions.patch) | demo/Supabase 인증과 demo seed                      | `feat(auth): add demo and Supabase sessions`             | 인증 검토                |
|          [12](commits/0012-feat-api-expose-the-rental-record-endpoints.patch) | route, middleware, server lifecycle                 | `feat(api): expose the rental record endpoints`          | API 직접 호출            |
|     [13](commits/0013-test-api-cover-records-ownership-and-inspections.patch) | record, 소유권, inspection 통합 사례                | `test(api): cover records ownership and inspections`     | 대상 API 테스트          |
|            [14](commits/0014-test-api-cover-photos-sharing-and-cleanup.patch) | photo, 공유, storage, 삭제, cleanup 사례            | `test(api): cover photos sharing and cleanup`            | `npm test`               |
|     [15](commits/0015-feat-web-add-the-public-and-authentication-shell.patch) | 실행 가능한 landing과 인증 애플리케이션             | `feat(web): add the public and authentication shell`     | 화면 체크포인트 5        |
|                  [16](commits/0016-feat-stays-add-record-setup-screens.patch) | record 목록, 생성, 개요, setup                      | `feat(stays): add record setup screens`                  | 화면 체크포인트 6        |
|      [17](commits/0017-feat-inspections-add-the-room-by-room-workspace.patch) | observation 수정, photo, 완료 전 검토               | `feat(inspections): add the room-by-room workspace`      | 화면 체크포인트 7        |
|       [18](commits/0018-feat-reports-add-printable-reports-and-sharing.patch) | report 상세, 비교, 공유, 인쇄 layout                | `feat(reports): add printable reports and sharing`       | 화면 체크포인트 8        |
|    [19](commits/0019-test-e2e-cover-the-complete-rental-record-journey.patch) | 주요 브라우저 흐름 자동화                           | `test(e2e): cover the complete rental record journey`    | Playwright               |
|         [20](commits/0020-build-package-the-application-for-deployment.patch) | production build와 Docker runtime                   | `build: package the application for deployment`          | built server와 Docker    |
|                      [21](commits/0021-ci-run-checks-and-browser-tests.patch) | 지속적 통합 workflow                                | `ci: run checks and browser tests`                       | workflow 검토            |
|               [22](commits/0022-docs-add-setup-testing-and-code-guides.patch) | 사용, 테스트, 배포, 코드 읽기 문서                  | `docs: add setup testing and code guides`                | 처음 읽는 사람 기준 검토 |

## 코드 작성 순서 64개

아래 64개는 권장 커밋 64개가 아니다. 실제 커밋 22개 안에서 무엇을 먼저 입력할지 보여 주는 작은 작성 단위다. 각 번호는 해당 diff 파일로 연결된다.

<details>
<summary><strong>01–12 · 명세, workspace, 공통 계약</strong></summary>

|                                                                        # | 이 단계에서 작성할 내용             |
| -----------------------------------------------------------------------: | ----------------------------------- |
|             [01](patches/0001-docs-define-MVP-scope-and-user-flow.patch) | MVP 범위와 사용자 흐름 정의         |
|     [02](patches/0002-docs-spell-out-inspection-and-sharing-rules.patch) | inspection, report, 공유 동작 명시  |
|              [03](patches/0003-docs-sketch-the-data-model-and-API.patch) | 구조, data, API 경계 초안           |
|  [04](patches/0004-docs-add-delivery-plan-and-acceptance-criteria.patch) | 구현 순서와 완료 조건 추가          |
|                   [05](patches/0005-chore-add-repository-defaults.patch) | 저장소 기본 파일 추가               |
|                     [06](patches/0006-chore-set-up-npm-workspaces.patch) | npm workspace 정의                  |
|                  [07](patches/0007-chore-lock-dependency-versions.patch) | dependency version 고정             |
|    [08](patches/0008-chore-configure-TypeScript-linting-and-tests.patch) | TypeScript, format, lint, test 구성 |
| [09](patches/0009-feat-contracts-add-room-and-condition-constants.patch) | domain constant 추가                |
|  [10](patches/0010-feat-contracts-add-inspection-and-report-types.patch) | inspection과 report type 추가       |
|  [11](patches/0011-feat-contracts-validate-stays-and-observations.patch) | 입력과 domain validation 추가       |
| [12](patches/0012-test-contracts-cover-dates-and-comparison-rules.patch) | 공통 규칙 테스트                    |

</details>

<details>
<summary><strong>13–20 · Schema와 runtime adapter</strong></summary>

|                                                                             # | 이 단계에서 작성할 내용               |
| ----------------------------------------------------------------------------: | ------------------------------------- |
|          [13](patches/0013-feat-db-add-stays-rooms-and-checklist-items.patch) | stay, room, item table 추가           |
|             [14](patches/0014-feat-db-add-inspections-and-observations.patch) | inspection과 observation 추가         |
|                    [15](patches/0015-feat-db-track-private-photo-files.patch) | private photo metadata 추가           |
|        [16](patches/0016-feat-db-add-immutable-reports-and-share-links.patch) | 불변 report와 share link 추가         |
|              [17](patches/0017-feat-api-validate-runtime-configuration.patch) | runtime configuration 검증            |
| [18](patches/0018-feat-storage-support-local-and-Supabase-photo-storag.patch) | local/Supabase storage adapter 추가   |
|                [19](patches/0019-feat-db-support-PostgreSQL-and-PGlite.patch) | PostgreSQL/PGlite adapter 추가        |
|                      [20](patches/0020-feat-db-run-migrations-in-order.patch) | 순서가 보장되는 migration 실행기 추가 |

</details>

<details>
<summary><strong>21–36 · API service와 server</strong></summary>

|                                                                             # | 이 단계에서 작성할 내용          |
| ----------------------------------------------------------------------------: | -------------------------------- |
|           [21](patches/0021-feat-api-return-consistent-error-responses.patch) | API error 형식 통일              |
|                        [22](patches/0022-feat-api-validate-route-input.patch) | route 입력 검증                  |
|        [23](patches/0023-feat-api-map-database-rows-to-response-models.patch) | row mapping과 소유권 helper 추가 |
|            [24](patches/0024-feat-stays-create-and-view-rental-records.patch) | record 생성과 조회               |
|            [25](patches/0025-feat-stays-edit-rooms-and-checklist-items.patch) | 구조 수정과 archive              |
|             [26](patches/0026-feat-inspections-save-draft-observations.patch) | inspection draft 저장            |
| [27](patches/0027-feat-inspections-complete-reports-and-start-move-out.patch) | report 완료와 move-out 시작      |
|               [28](patches/0028-feat-photos-validate-and-store-uploads.patch) | upload 검증과 저장               |
|          [29](patches/0029-feat-photos-remove-and-serve-private-photos.patch) | private photo 삭제와 제공        |
|         [30](patches/0030-feat-reports-list-and-read-completed-reports.patch) | 완료 report 조회                 |
|               [31](patches/0031-feat-sharing-add-expiring-report-links.patch) | 만료되는 share link 생성         |
| [32](patches/0032-feat-cleanup-purge-deleted-records-and-orphaned-phot.patch) | 삭제 record와 orphan photo 정리  |
|         [33](patches/0033-feat-auth-support-demo-and-Supabase-sessions.patch) | demo/Supabase 사용자 인증        |
|                 [34](patches/0034-feat-demo-seed-sample-rental-records.patch) | demo data seed                   |
|                        [35](patches/0035-feat-api-wire-business-routes.patch) | 업무 route 연결                  |
|                    [36](patches/0036-feat-api-start-the-Express-server.patch) | Express server 조립              |

</details>

<details>
<summary><strong>37–40 · API 통합 테스트</strong></summary>

|                                                                      # | 이 단계에서 작성할 내용         |
| ---------------------------------------------------------------------: | ------------------------------- |
|         [37](patches/0037-test-api-add-integration-test-helpers.patch) | 통합 테스트 helper 추가         |
| [38](patches/0038-test-api-cover-ownership-and-inspection-rules.patch) | 소유권과 inspection 규칙 테스트 |
|     [39](patches/0039-test-api-cover-photos-sharing-and-cleanup.patch) | photo, 공유, cleanup 테스트     |
|    [40](patches/0040-test-storage-reject-unsafe-bucket-settings.patch) | storage 시작 안전성 테스트      |

</details>

<details>
<summary><strong>41–59 · Web 애플리케이션</strong></summary>

|                                                                             # | 이 단계에서 작성할 내용          |
| ----------------------------------------------------------------------------: | -------------------------------- |
|           [41](patches/0041-feat-web-add-the-Vite-shell-and-API-client.patch) | Vite shell과 API client 추가     |
|                 [42](patches/0042-style-web-add-the-base-visual-system.patch) | 기본 visual system 추가          |
|    [43](patches/0043-feat-web-add-shared-feedback-and-modal-components.patch) | 공통 component 추가              |
|              [44](patches/0044-feat-auth-keep-browser-sessions-in-sync.patch) | 브라우저 인증 상태 관리          |
|           [45](patches/0045-feat-auth-add-sign-in-and-recovery-screens.patch) | 계정 화면 추가                   |
|    [46](patches/0046-feat-reports-format-dates-and-condition-summaries.patch) | report 값 표시 형식 추가         |
|                        [47](patches/0047-feat-web-add-the-landing-page.patch) | landing page 추가                |
|                         [48](patches/0048-feat-stays-add-the-stay-form.patch) | 재사용 가능한 stay form 추가     |
|        [49](patches/0049-feat-stays-add-record-list-and-creation-pages.patch) | record 목록과 생성 화면 추가     |
|              [50](patches/0050-feat-stays-add-the-record-overview-page.patch) | record 개요 추가                 |
|            [51](patches/0051-feat-setup-edit-rooms-and-checklist-items.patch) | room/checklist setup 추가        |
| [52](patches/0052-feat-inspections-edit-observations-and-upload-photos.patch) | observation과 photo 수정         |
|      [53](patches/0053-feat-inspections-add-the-room-by-room-workspace.patch) | inspection 작업 공간 추가        |
|           [54](patches/0054-feat-inspections-add-review-and-completion.patch) | 검토와 완료 처리 추가            |
|       [55](patches/0055-feat-reports-render-printable-report-snapshots.patch) | 인쇄 가능한 report snapshot 표시 |
|           [56](patches/0056-feat-sharing-manage-read-only-report-links.patch) | 읽기 전용 share link 관리        |
|                    [57](patches/0057-feat-reports-list-report-versions.patch) | report version 목록 추가         |
|    [58](patches/0058-feat-reports-show-reports-and-move-in-comparisons.patch) | report와 비교 화면 추가          |
|            [59](patches/0059-feat-web-connect-routes-and-mount-the-app.patch) | route 연결과 React mount         |

</details>

<details>
<summary><strong>60–64 · 브라우저 테스트, 전달, 문서</strong></summary>

|                                                                        # | 이 단계에서 작성할 내용      |
| -----------------------------------------------------------------------: | ---------------------------- |
|   [60](patches/0060-test-e2e-cover-the-main-rental-record-journey.patch) | 주요 브라우저 흐름 테스트    |
| [61](patches/0061-build-package-the-app-for-local-and-Docker-runs.patch) | local/Docker build package   |
|                 [62](patches/0062-ci-run-checks-and-browser-tests.patch) | CI check 추가                |
|          [63](patches/0063-docs-add-setup-testing-and-code-guides.patch) | setup, test, code guide 추가 |
|                     [64](patches/0064-docs-add-the-project-README.patch) | 프로젝트 README 추가         |

</details>

## 큰 파일은 어떻게 나눠서 작성하나?

한 파일을 한 번에 완성할 필요는 없다. 아래 표처럼 책임이 확장되는 지점에서 멈추고 다음 diff에서 이어 쓰는 편이 자연스럽다.

| 파일                              | 작성 단계              | 나누는 기준                                     |
| --------------------------------- | ---------------------- | ----------------------------------------------- |
| `docs/PROJECT_SPEC.md`            | 01–04                  | 범위 → 동작 → 구조 → 완료 조건                  |
| `packages/contracts/src/index.ts` | 09–11                  | constant → model → validation                   |
| `db/migrations/001_initial.sql`   | 13–16                  | 기본 구조 → inspection → photo → report/sharing |
| `apps/api/src/db.ts`              | 19–20                  | connection/transaction → migration runner       |
| `stays.ts`                        | 24–25                  | 생성/조회 → 구조 수정/archive                   |
| `inspections.ts`                  | 26–27                  | draft 수정 → 완료/move-out/비교                 |
| `photos.ts`                       | 28–29                  | upload → 삭제/권한 있는 조회                    |
| `reports.ts`                      | 30–31                  | report 조회 → 공유                              |
| `App.module.css`                  | 42, 44, 51, 52, 55, 58 | 공통 UI부터 기능 화면까지 점진 확장             |
| `InspectionPage.tsx`              | 53–54                  | 작업 공간 → 완료 전 검토                        |
| `ReportsPage.tsx`                 | 57–58                  | 목록 → 상세/비교                                |

## patch를 직접 적용하는 방법

직접 작성하는 연습이 목적이라면 patch를 답안처럼 참고한다. 완성 이력을 빠르게 재현하거나 특정 단계에서 실행 상태를 확인하려면 아래처럼 적용한다.

실제 커밋 하나만 적용하고 자신의 Git identity로 커밋:

```powershell
$patch = Get-Content (Join-Path $tutorial 'commit-series') | Select-Object -First 1
$subject = (Get-Content (Join-Path $tutorial 'recommended-commit-messages.txt') | Select-Object -First 1) -replace '^\d+\s+', ''
git -C $target apply --check (Join-Path $tutorial "commits\$patch")
git -C $target apply (Join-Path $tutorial "commits\$patch")
git -C $target add --all
git -C $target diff --cached --check
git -C $target commit -m $subject
```

실제 커밋 22개를 모두 적용:

```powershell
$patches = Get-Content (Join-Path $tutorial 'commit-series')
$subjects = Get-Content (Join-Path $tutorial 'recommended-commit-messages.txt')
for ($index = 0; $index -lt $patches.Count; $index++) {
    $patchPath = Join-Path $tutorial "commits\$($patches[$index])"
    $subject = $subjects[$index] -replace '^\d+\s+', ''
    git -C $target apply --check $patchPath
    if ($LASTEXITCODE -ne 0) { throw "Patch check failed: $($patches[$index])" }
    git -C $target apply $patchPath
    git -C $target add --all
    git -C $target diff --cached --check
    git -C $target commit -m $subject
}
```

`git apply --check`가 먼저 실행되므로 맞지 않는 patch는 working tree를 바꾸기 전에 중단된다. 이 방식은 patch에 기록된 tutorial author를 가져오지 않고, 위에서 설정한 자신의 Git identity로 커밋한다.

## 생성된 이력 검증

README 링크, 실제 커밋 22개, 금지 경로와 secret, 최종 추적 파일 목록을 함께 검증한다.

```powershell
pwsh -NoProfile -File .\docs\build-from-scratch\verify-commit-series.ps1
```

64개 작성 단계는 별도로 검증한다.

```powershell
pwsh -NoProfile -File .\docs\build-from-scratch\verify-series.ps1
```

프로젝트 소스가 바뀌었을 때만 다음 생성기를 다시 실행한다.

- [generate-commit-series.mjs](generate-commit-series.mjs)
- [generate-series.mjs](generate-series.mjs)
