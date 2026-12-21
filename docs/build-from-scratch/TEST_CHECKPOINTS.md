# 중간 테스트와 화면 확인 체크포인트

이 문서는 권장 커밋 22개를 따라가면서 언제 멈춰 무엇을 확인해야 하는지 설명한다. 파일 하나를 수정할 때마다 전체 테스트를 반복하기보다, 방금 추가한 위험에 맞는 가장 작은 검증부터 실행한다.

자동 테스트가 통과해도 화면을 직접 보는 과정은 생략하지 않는다. 반대로 화면이 정상으로 보여도 소유권, 동시 수정, 불변 report 같은 규칙은 자동 테스트로 다시 확인한다.

## 결과를 기록하는 방법

각 체크포인트가 끝날 때 작업 기록이나 pull request에 한 줄을 남긴다.

| 기록 항목             | 예시                                                  |
| --------------------- | ----------------------------------------------------- |
| Commit                | `feat(stays): add record setup screens`               |
| 환경                  | Windows 11, Node 24.x, Chromium, 1440×900             |
| 자동 검증             | `npm run typecheck` 통과                              |
| 화면 검증             | record 생성, room 이름 변경, 새로고침 후 값 유지 확인 |
| 증거                  | `evidence/16-room-setup.png`                          |
| 아직 확인하지 못한 것 | 실제 Supabase email 발송은 배포 환경에서 확인 예정    |

권장 증거 파일명:

```text
evidence/
  15-landing-desktop.png
  15-login-error.png
  16-record-list.png
  16-room-setup-mobile.png
  17-inspection-mobile.png
  17-photo-retry.png
  18-report-comparison.png
  18-print-preview.png
  18-shared-report.png
```

스크린샷만 남기지 말고 “무엇을 확인했는지”를 한 문장으로 함께 적는다. 실패 화면을 확인했다면 사용한 입력과 기대한 결과도 남긴다. terminal이나 screenshot에는 실제 secret, access token, 전체 share URL을 포함하지 않는다.

## 공통 실행 환경

Node.js 24와 Chromium을 사용한다. dependency는 커밋 02 이후 설치한다.

```powershell
node --version
npm --version
npm ci
```

API와 web을 한 terminal에서 함께 실행하거나 두 terminal로 나누어 실행할 수 있다.

```powershell
# 함께 실행
npm run dev

# 따로 실행
npm run dev:api
npm run dev:web
```

| 항목           | 값                                     |
| -------------- | -------------------------------------- |
| Web            | `http://127.0.0.1:5173`                |
| API            | `http://127.0.0.1:3001`                |
| 첫 번째 사용자 | `jordan@example.com` / `demo-pass-123` |
| 두 번째 사용자 | `taylor@example.com` / `demo-pass-123` |

깨끗한 demo data로 다시 시작하려면 server를 먼저 종료한 뒤 `.data`를 날짜가 붙은 backup 이름으로 변경한다. 하나의 PGlite 디렉터리를 두 process에서 동시에 열지 않는다.

---

## 체크포인트 1 · 커밋 03 · Domain 규칙

대상: `feat(contracts): define rental record rules`

```powershell
npx vitest run tests/contracts.test.ts
npx tsc --noEmit -p tsconfig.tests.json
```

test 이름과 출력에서 다음을 확인한다.

- 존재하지 않는 달력 날짜를 거부한다.
- state code와 time zone은 지원 범위를 벗어날 수 없다.
- issue, not-applicable, not-checked 상태에는 필요한 메모가 있어야 한다.
- move-in과 move-out 비교 category가 일관되게 계산된다.
- 안전하지 않은 runtime 설정에서는 demo mode가 실행되지 않는다.

아직 UI가 없는 시점이다. 구현을 읽지 않고도 domain 이름과 실패 message를 이해할 수 있는지 검토한다. validation message가 지나치게 기술적이면 이때 바로 다듬는다.

---

## 체크포인트 2 · 커밋 05 · Database와 storage

대상: `feat(runtime): add database and photo storage adapters`

migration을 두 번 실행한다. 두 번째 실행은 오류가 아니라 아무 작업도 하지 않는 성공이어야 한다.

```powershell
npm run db:migrate
npm run db:migrate
```

다음을 확인한다.

- `.data/db`가 생성된다.
- `git status`에 `.data`가 나타나지 않는다.
- `app.schema_migrations`에 `001_initial.sql`이 한 번만 기록된다.
- hosted mode에 필요한 값이 빠졌으면 애플리케이션 시작 전에 실패한다.

잘못된 configuration이 실제로 거부되는지 잠시 확인한 뒤 환경 변수를 제거한다.

```powershell
$env:APP_MODE='supabase'
npm run db:migrate
Remove-Item Env:APP_MODE
```

terminal 캡처나 screenshot에 실제 key를 포함하지 않는다.

---

## 체크포인트 3 · 커밋 12 · 실행 가능한 API

대상: `feat(api): expose the rental record endpoints`

```powershell
npx tsc --noEmit -p apps/api/tsconfig.json
npm run dev:api
```

다른 PowerShell terminal에서 호출한다.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
Invoke-RestMethod http://127.0.0.1:3001/api/config

$login = Invoke-RestMethod `
  -Method Post `
  -Uri http://127.0.0.1:3001/api/demo/login `
  -ContentType 'application/json' `
  -Body '{"email":"jordan@example.com","password":"demo-pass-123"}'

$headers = @{ Authorization = "Bearer $($login.accessToken)" }
Invoke-RestMethod -Headers $headers http://127.0.0.1:3001/api/me
Invoke-RestMethod -Headers $headers http://127.0.0.1:3001/api/stays
```

기대 결과:

- health 응답은 `{ status: "ok" }`다.
- config 응답은 demo authentication을 사용 중이라고 알려 준다.
- 올바른 계정은 token과 user를 반환한다.
- 인증 없이 `/api/stays`를 호출하면 `401`을 반환한다.
- 존재하지 않는 API path는 공통 JSON error 형식을 반환한다.
- API 응답에는 `Cache-Control: private, no-store`가 있다.
- log에 share token이 포함된 전체 path가 출력되지 않는다.

성공 요청만 확인하지 말고 잘못된 password, 빠진 body, 없는 record ID도 한 번씩 호출해 error 형식이 동일한지 본다.

---

## 체크포인트 4 · 커밋 14 · API 통합 테스트

대상: `test(api): cover photos sharing and cleanup`

```powershell
npm test
npm run test:api
```

다음 동작을 test가 포함하는지 확인한다.

- 다른 사용자의 record를 읽거나 수정할 수 없다.
- 오래된 edit version으로 저장하면 conflict가 발생한다.
- 완료 요청을 재시도해도 중복 report가 생성되지 않는다.
- move-out의 비교 기준이 되는 move-in version은 나중에 바뀌지 않는다.
- draft에서 사진을 제거해도 과거 report의 사진은 유지된다.
- 만료되거나 취소된 report/photo link는 더 이상 열리지 않는다.
- public Supabase bucket 설정은 거부된다.
- cleanup을 반복 실행해도 안전하며 report photo는 보존된다.

문제를 찾는 중이라면 전체 suite보다 좁은 파일부터 실행한다.

```powershell
npx vitest run tests/api/records.test.ts
npx vitest run tests/api/photos-sharing.test.ts
npx vitest run tests/storage-config.test.ts
```

---

## 체크포인트 5 · 커밋 15 · Landing과 인증

대상: `feat(web): add the public and authentication shell`

```powershell
npm run typecheck
npm run dev
```

### Desktop 약 1440×900

1. `/`를 열어 brand, 제품 설명, sample report, 사용 순서가 자연스럽게 읽히는지 본다.
2. `Sign in`이 보이되 페이지 제목과 시각적으로 경쟁하지 않는지 확인한다.
3. `/login`을 열고 모든 input에 연결된 label이 눈에 보이는지 확인한다.
4. 틀린 password로 제출한다. 입력값은 유지되고 error는 쉽게 읽혀야 한다.
5. Jordan으로 로그인한다. `/stays`에 임시 “You are signed in” 화면이 나타나야 한다.
6. 같은 tab에서 새로고침한다. session이 유지되어야 한다.
7. 로그아웃하면 login route로 돌아오는지 확인한다.

### Keyboard와 좁은 화면

1. mouse 없이 `Tab`, `Shift+Tab`, `Enter`만으로 로그인한다.
2. 첫 번째 Tab에서 `Skip to content`가 나타나는지 확인한다.
3. viewport를 `390×844`로 바꾼다. 가로 scroll이 생기면 안 된다.
4. 200% zoom에서 input과 action이 겹치지 않는지 확인한다.
5. browser console에 React error가 없는지 확인한다.

### 템플릿처럼 보이지 않는지 검토

기능이 맞는지만 보지 말고, 실제 기록 도구의 정보 구조로 보이는지 확인한다.

- 실제 room, item, date, status가 시각적 위계를 만들고 있는가?
- 장식만을 위한 gradient, 큰 icon tile, 의미 없는 badge가 없는가?
- 모든 내용을 둥근 card에 넣거나 같은 크기의 3열 소개로 반복하지 않았는가?
- landing page와 작업 화면의 밀도가 목적에 맞게 다른가?
- headline/subheadline/card가 기계적으로 반복되지 않고 문구가 구체적인가?
- 상태를 표시하는 badge와 실제 action만 강조되고 있는가?

이 항목은 “AI가 만들었는지”를 추측하는 검사가 아니다. 흔한 생성형 SaaS template의 반복 구조를 피하고, Rental Record의 실제 작업에 맞는 이유 있는 선택인지 검토하는 과정이다.

남길 화면:

```text
evidence/15-landing-desktop.png
evidence/15-login-mobile.png
evidence/15-login-error.png
```

---

## 체크포인트 6 · 커밋 16 · Record 생성과 setup

대상: `feat(stays): add record setup screens`

### 주요 사용자 흐름

1. Jordan으로 로그인한다.
2. `New record`를 연다.
3. 필수 값을 비운 채 제출하고 field 가까이에 error가 표시되는지 본다.
4. title, city, state, time zone, room 두 개 이상을 입력한다.
5. 저장하고 목록 card의 title과 location이 올바른지 확인한다.
6. record를 열어 move-in이 draft 상태인지 확인한다.
7. room 하나의 이름을 바꾸고 checklist item 하나를 추가한다.
8. 새로고침한 뒤 두 변경이 모두 유지되는지 확인한다.
9. record를 archive하고 archived tab에서 찾은 뒤 복원한다.

### 소유권

1. 현재 record URL을 복사한다.
2. 로그아웃하고 Taylor로 로그인한다.
3. 복사한 URL을 연다.
4. Jordan의 title, address, room, action이 노출되지 않는지 확인한다.

단순히 “접근 금지” message가 보이는지만 확인하지 않는다. Network response body와 page source에도 다른 사용자의 data가 포함되지 않아야 한다.

### 화면 동작

- record가 하나도 없는 상태와 검색 결과가 없는 상태는 서로 다른 message를 사용한다.
- 긴 title과 address가 card 밖으로 넘치지 않는다.
- archive/delete action은 primary action과 시각적으로 구별된다.
- setup은 390px 너비에서도 사용할 수 있다.
- 이동 중 새로고침해도 빈 화면이 되지 않는다.

남길 화면:

```text
evidence/16-record-list.png
evidence/16-new-record-validation.png
evidence/16-room-setup-mobile.png
```

---

## 체크포인트 7 · 커밋 17 · Inspection과 photo

대상: `feat(inspections): add the room-by-room workspace`

이 커밋에서는 draft 수정과 완료 전 검토까지 확인한다. 완료된 report로 이동하는 화면은 다음 커밋에서 추가된다.

### Observation 저장

1. Jordan의 move-in inspection을 연다.
2. inspection date를 저장한다.
3. 첫 번째 item을 `No issue observed`로 저장한다.
4. 다른 item에서 `Issue noted`를 선택하고 note 없이 저장한다.
5. error가 해당 item 가까이에 나타나는지 확인한다.
6. note를 추가하고 저장한 뒤 다른 room으로 갔다가 돌아온다.
7. 저장한 condition과 note가 유지되는지 확인한다.

### Photo

1. JPEG 또는 PNG 하나를 선택한다.
2. 선택 직후의 preview 상태와 upload 완료 상태가 시각적으로 다른지 확인한다.
3. thumbnail을 눌러 큰 preview를 연다.
4. Network 도구에서 응답이 `image/webp`인지 확인한다.
5. photo를 제거하고 새로고침한다.
6. 10 MiB가 넘는 파일과 이미지가 아닌 파일을 시도하고 error를 확인한다.

### 저장 실패 복구

1. 저장하지 않은 note를 입력하고 Network를 Offline으로 바꾼다.
2. 저장을 누른다. 실패 후에도 note가 input에 남아 있어야 한다.
3. Online으로 돌아와 다시 저장한다.
4. 저장하지 않은 text를 입력하고 다른 page로 이동한다. 경고가 나타나야 한다.

### 두 tab의 동시 수정

1. 같은 inspection을 두 tab에서 연다.
2. 첫 번째 tab에서 값을 저장한다.
3. 두 번째 tab에서 다른 값을 저장한다.
4. 첫 번째 값을 조용히 덮어쓰지 않고 두 번째 tab에 conflict를 알려 주는지 확인한다.

### Mobile

`390×844`에서 room navigation, condition, note, photo, save action에 모두 접근할 수 있어야 한다. focus된 input이 고정 UI나 mobile keyboard 뒤에 가려지지 않아야 한다.

남길 화면:

```text
evidence/17-inspection-desktop.png
evidence/17-inspection-mobile.png
evidence/17-photo-preview.png
evidence/17-save-retry.png
```

---

## 체크포인트 8 · 커밋 18 · Report, 비교, 공유

대상: `feat(reports): add printable reports and sharing`

### 완료 처리

1. 완료하지 않은 item이 있는 상태로 Review를 연다.
2. 빠진 condition/note가 room과 item 기준으로 묶여 보이는지 확인한다.
3. 모든 item을 완료하고 move-in report version 1을 만든다.
4. report에 확정 당시의 date, room, condition, note, photo가 표시되는지 확인한다.

### Version

1. inspection을 다시 연다.
2. note 하나를 바꾸고 version 2를 완료한다.
3. 목록에 두 version이 모두 있는지 확인한다.
4. version 1을 열어 예전 note와 photo가 바뀌지 않았는지 확인한다.

### Move-out 비교

1. move-out을 시작한다.
2. item identity는 move-in과 같지만 observation은 비어 있는지 확인한다.
3. condition 하나 이상을 다르게 기록하고 move-out을 완료한다.
4. changed, same, review-notes, unavailable category를 확인한다.
5. room filter와 comparison filter를 바꾸며 결과가 맞는지 본다.

### Share link

1. 완료된 report 하나에 대해 하루짜리 link를 만든다.
2. 로그인하지 않은 비공개 창에서 연다.
3. report와 photo는 보이지만 수정 action과 다른 version은 보이지 않는지 확인한다.
4. owner 창에서 link를 revoke한다.
5. 비공개 창을 새로고침해 접근이 중단되는지 확인한다.

주소 표시줄이나 screenshot에 실제 token이 남지 않도록 증거 이미지를 정리한다.

### 인쇄 미리보기

- navigation, button, 공유 control이 출력물에서 사라진다.
- room heading 하나만 페이지 아래쪽에 떨어져 있지 않다.
- 이미지가 페이지 영역 밖으로 넘치지 않는다.
- move-in/move-out column을 읽을 수 있다.
- share token이 인쇄되지 않도록 browser의 URL header/footer를 끈다.

남길 화면:

```text
evidence/18-report-version-list.png
evidence/18-move-out-comparison.png
evidence/18-shared-report.png
evidence/18-revoked-link.png
evidence/18-print-preview.png
```

---

## 체크포인트 9 · 커밋 19 · 브라우저 자동화

대상: `test(e2e): cover the complete rental record journey`

```powershell
npx playwright install chromium
npm run test:e2e
```

실패했다고 바로 재실행하지 말고 Playwright report, screenshot, trace를 먼저 본다.

```powershell
npx playwright show-report
```

E2E가 통과해도 체크포인트 5–8의 수동 확인을 대신할 수는 없다. 자동화는 시각적 위계, 자연스러운 문구, 인쇄 구성, mobile keyboard 사용성을 판단하지 못한다.

반대로 수동으로 한 번 성공한 흐름도 E2E를 대신하지 않는다. login, record 생성, inspection 완료, report 확인처럼 계속 깨질 수 있는 핵심 흐름은 자동화로 남긴다.

---

## 체크포인트 10 · 커밋 20–22 · Build와 전달

### 전체 검증

```powershell
npm run check
npm run build
npm run start
```

build된 애플리케이션을 <http://127.0.0.1:3001>에서 연다.

1. 주소 표시줄에 `/`, `/login`, `/stays`, report path를 각각 직접 입력한다.
2. 각 path에서 새로고침하고 SPA fallback이 작동하는지 확인한다.
3. login, photo 표시, share link 확인을 다시 실행한다.
4. console에 Vite development 관련 error나 missing source map error가 없는지 확인한다.

### Docker

```powershell
docker compose up --build
```

다음을 확인한다.

- runtime이 non-root user로 실행된다.
- volume 덕분에 container를 재시작해도 demo data가 남는다.
- health check가 성공한다.
- production에서는 demo mode를 사용하지 않는다.
- Vite가 아니라 Express service만 외부에 노출된다.

### 생성된 Git 이력

```powershell
pwsh -NoProfile -File .\docs\build-from-scratch\verify-commit-series.ps1
```

결과에서 다음 세 가지를 모두 확인한다.

- 권장 커밋 링크가 모두 존재한다.
- patch 22개가 순서대로 적용된다.
- 최종 Git 추적 파일이 학습 도구 내부의 `expected-tree.sha256`과 정확히 일치한다.
- local data, build output, test artifact, screenshot, secret, 개인 절대경로가 어떤 patch에도 없다.

64개의 작은 작성 단계도 바뀌었다면 별도로 확인한다.

```powershell
pwsh -NoProfile -File .\docs\build-from-scratch\verify-series.ps1
```
