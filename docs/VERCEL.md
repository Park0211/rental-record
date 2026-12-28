# 학생용 배포 가이드: Vercel + Neon + Supabase

이 프로젝트에서 Vercel은 웹 화면과 `/api/*` 요청을 처리한다. Neon은 기록·점검·보고서가 저장되는 PostgreSQL 데이터베이스이다. Supabase는 이메일 로그인과 비공개 사진 버킷만 담당한다. **앱의 테이블은 Neon에만 만든다.**

| 서비스   | 가입·관리 화면                                      | 이 프로젝트에서 사용할 기능            |
| -------- | --------------------------------------------------- | -------------------------------------- |
| Vercel   | [Vercel 대시보드](https://vercel.com/dashboard)     | 웹 정적 파일, API 함수, 매일 정리 실행 |
| Neon     | [Neon 콘솔](https://console.neon.tech/)             | 앱 데이터베이스                        |
| Supabase | [Supabase 대시보드](https://supabase.com/dashboard) | Auth, Private Storage                  |

각 서비스의 무료 조건은 배포 시점에 [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Neon 요금제](https://neon.com/pricing), [Supabase 요금제](https://supabase.com/pricing)에서 확인한다. 아래 순서는 세 서비스의 계정을 이미 만들었거나 만들 수 있다는 전제이다.

## 1. ZIP을 받고 로컬 검사를 끝낸다

제공된 `rental-record-vercel-neon-supabase.zip`은 **전체 소스 스냅샷**이다. `.git`, `.env`, `node_modules`, 로컬 데이터, 빌드 결과는 들어 있지 않다. 기존 Git 저장소에서 작업 중이라면 ZIP의 파일을 기존 저장소에 반영하고, 기존 `.git` 폴더는 유지한다. 반영 전후에 `git status --short`로 바뀐 파일을 확인한다.

학생 Mac에서는 [Node.js 공식 다운로드](https://nodejs.org/en/download)에서 **24.x 중 24.15.0 이상**을 설치한다. 다운로드 페이지가 다른 주 버전을 기본으로 보여주더라도 이 프로젝트는 24.x를 사용한다. 기존 24.4.1에서는 `npm ci`가 의존성 엔진 검사에서 실패할 수 있다.

프로젝트 루트, 즉 `package.json`이 있는 폴더에서 실행한다.

```bash
node --version
npm ci
npm run format:check
npm run check
npx playwright install chromium
npm run test:e2e
```

`node --version`은 `v24.15.0` 이상인 24.x가 나와야 한다. `npm ci`는 `package-lock.json`을 기준으로 설치한다. `npm run check`는 타입 검사, 린트, 단위·API 테스트, 빌드를 차례로 실행한다. 현재 소스 기준 테스트의 예상 결과는 62개 통과이다. `npm run test:e2e`의 예상 결과는 Chromium 테스트 4개 통과이다. **여기까지 실패하면 먼저 로컬 오류를 해결한다.** [프로젝트 테스트 안내](TESTING.md)에도 검사 범위가 적혀 있다.

## 2. Neon에서 데이터베이스와 연결 문자열 두 개를 준비한다

1. [Neon 콘솔](https://console.neon.tech/)에서 무료 프로젝트와 데이터베이스를 만든다.
2. 프로젝트의 **Connect**를 열고 사용할 데이터베이스와 역할을 선택한다.
3. **Connection pooling**을 끈 상태에서 직접 연결 URL을 복사한다. 이 URL은 학생 컴퓨터에서 `npm run db:migrate`에 사용한다.
4. Connection pooling을 켜고 풀링 URL을 복사한다. 호스트 이름에 `-pooler`가 있어야 한다. 이 URL은 Vercel의 `DATABASE_URL`에 사용한다.

[Neon 연결 풀링 문서](https://neon.com/docs/connect/connection-pooling)는 마이그레이션에는 직접 연결을, 웹·서버리스 앱에는 풀링 연결을 안내한다. 두 URL은 비밀번호를 포함하므로 공개 저장소나 채팅에 붙이지 않는다. Neon 콘솔이 제공한 전체 URL을 복사하고, URL의 `?sslmode=require` 같은 옵션도 유지한다.

## 3. Supabase에서 Auth와 비공개 버킷을 준비한다

1. [Supabase 대시보드](https://supabase.com/dashboard)에서 프로젝트를 만든다. 이 프로젝트의 데이터베이스는 앱 테이블 용도로 사용하지 않는다.
2. **Authentication → Sign In / Providers**에서 이메일 로그인을 켜고 확인 메일을 사용한다. 설정 위치는 [Supabase 이메일 확인 안내](https://supabase.com/docs/guides/security/production-checklist)를 따른다.
3. **Storage → New bucket**에서 이름을 정확히 `condition-photos`로 입력한다. **Public**을 끈 비공개 버킷으로 만든다. [버킷 만들기](https://supabase.com/docs/guides/storage/buckets/creating-buckets)를 참고한다.
4. 프로젝트의 **Connect** 또는 **Settings → API Keys**에서 Project URL, 브라우저용 키, 서버 전용 키를 확인한다. [키 찾기와 구분](https://supabase.com/docs/guides/getting-started/api-keys)을 참고한다.

현재 Supabase가 제공하는 **Publishable key / Secret key**는 각각 `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY`에 넣는다. 기존 **anon / service_role key**를 쓰는 경우에는 `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`도 지원한다. 한 쌍만 설정하면 된다. `SUPABASE_JWKS_URL`은 이 앱에서 사용하지 않는다. 서버 전용 키는 Vercel과 로컬 `.env`에만 넣고 브라우저 코드나 Git에 넣지 않는다. 버킷은 공개로 바꾸지 않는다.

**무료 메일 발송의 범위:** Supabase 기본 SMTP는 프로젝트 팀에 허용된 이메일 주소로만 보낼 수 있다. 먼저 팀 주소로 가입·비밀번호 재설정을 시험한다. 일반 사용자의 주소로 메일을 보내려면 [사용자 SMTP 설정](https://supabase.com/docs/guides/auth/auth-smtp)이 필요하다. 이 설정은 앱 코드 배포와 별개이다. Supabase 무료 프로젝트는 비활성 기간 뒤 일시 정지될 수 있으므로 [현재 요금제 안내](https://supabase.com/pricing)도 확인한다.

## 4. 학생 컴퓨터에서 Neon 마이그레이션을 한 번 실행한다

프로젝트 루트에 `.env`를 만든다. 아래의 예시 값을 실제 값으로 바꾼다. `APP_URL`은 사용할 Vercel HTTPS 주소를 적는다. 아직 주소가 확정되지 않았으면 예정 주소를 적어도 마이그레이션은 실행할 수 있다. 실제 배포 주소가 정해지면 6단계의 Vercel·Supabase 설정을 그 주소로 맞춘다.

```dotenv
APP_MODE=supabase
APP_URL=https://your-project.vercel.app
DATABASE_URL=postgresql://USER:PASSWORD@NEON-DIRECT-HOST/DBNAME?sslmode=require
DATABASE_SSL=true
SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY=YOUR_SECRET_KEY
SUPABASE_STORAGE_BUCKET=condition-photos
```

`DATABASE_URL`에는 **Neon 직접 연결 URL**을 넣는다. 마이그레이션 명령도 `APP_MODE=supabase` 설정 전체를 읽으므로 Supabase URL과 키를 함께 채운다.

```bash
npm run db:migrate
```

성공하면 `Database migrations applied.`가 출력된다. 이때 `app` 스키마와 프로젝트 테이블이 **Neon**에 생성된다. `npm run db:seed`는 로컬 데모용이므로 Neon에는 실행하지 않는다. `.env`는 `.gitignore`에 들어 있으므로 Git에 추가하지 않는다.

## 5. 검증한 코드를 학생 GitHub 저장소에 올린다

Vercel은 GitHub 저장소의 파일을 가져오므로 ZIP 안의 `api/index.ts`, `vercel.json`을 포함한 변경 파일이 학생 저장소에 있어야 한다. 기존 clone에 소스를 반영하고 1단계 검사를 끝낸 뒤 Git 작업을 **별도 단계**로 진행한다.

이번 배포 준비 작업의 파일 경계는 아래와 같다. 학생이 이전 단계를 직접 작성했다면 실제 커밋 직전에 `git status --short`로 자신의 변경 목록과 다시 대조한다.

| 구분                   | 파일                                                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 추가                   | `api/index.ts`, `vercel.json`, `tests/api/cleanup-cron.test.ts`, `docs/VERCEL.md`                                                                                                                                                                                                    |
| 수정: 서버·웹·계약     | `apps/api/src/app.ts`, `apps/api/src/config.ts`, `apps/api/src/db.ts`, `apps/api/src/errors.ts`, `apps/api/src/routes.ts`, `apps/api/src/services/photos.ts`, `apps/api/tsconfig.json`, `apps/web/src/features/inspections/ObservationEditor.tsx`, `packages/contracts/src/index.ts` |
| 수정: 테스트·설정·문서 | `tests/api/photos-sharing.test.ts`, `.env.example`, `.prettierignore`, `eslint.config.js`, `package.json`, `package-lock.json`, `README.md`, `docs/PROJECT_SPEC.md`, `docs/SETUP.md`                                                                                                 |
| 삭제                   | 없음                                                                                                                                                                                                                                                                                 |

```bash
git status --short
git add -A
git commit -m "chore(deploy): prepare Vercel, Neon, and Supabase hosting"
git push origin main
```

작업 브랜치가 `main`이 아니면 마지막 명령의 브랜치 이름을 실제 브랜치로 바꾼다. `git status --short`에 `.env`, `node_modules`, `.data`, `dist`가 보이면 커밋하기 전에 중단하고 `.gitignore` 적용 상태를 확인한다. 위 명령은 학생이 실행할 안내이며, 이 자료를 만들면서 커밋이나 푸시를 실행한 것은 아니다.

## 6. Vercel에 GitHub 저장소를 연결한다

1. [Vercel 대시보드](https://vercel.com/dashboard)에서 **New Project**를 눌러 학생 GitHub 저장소를 Import한다. [Git 저장소 배포 안내](https://vercel.com/docs/git)를 참고한다.
2. **Root Directory**는 저장소 루트로 둔다. `apps/web`를 지정하면 공통 패키지와 API를 함께 빌드하지 못한다.
3. Framework Preset을 묻는다면 **Other**를 선택한다. 저장소의 `vercel.json`에 Install Command `npm ci`, Build Command `npm run build`, Output Directory `dist/web`, API·화면 주소 라우팅이 이미 들어 있다. 화면에서도 값을 입력해야 한다면 같은 값으로 맞춘다. [Vercel 빌드 설정](https://vercel.com/docs/builds/configure-a-build)을 참고한다.
4. 프로젝트의 Node.js Version을 **24.x**로 설정한다.
5. 배포 전에 **Environment Variables**에서 다음 값을 **Production**에 등록한다. 키를 등록하거나 바꾼 뒤에는 새 배포가 필요하다. [환경 변수 설정 방법](https://vercel.com/docs/environment-variables/managing-environment-variables)을 참고한다.

| 변수                       | 입력할 값                                              | 보관   |
| -------------------------- | ------------------------------------------------------ | ------ |
| `APP_MODE`                 | `supabase`                                             | Config |
| `APP_URL`                  | 실제 `https://...vercel.app` 주소. 끝의 `/`는 생략한다 | Config |
| `DATABASE_URL`             | **Neon 풀링 URL** (`-pooler` 호스트)                   | Secret |
| `DATABASE_SSL`             | `true`                                                 | Config |
| `SUPABASE_URL`             | Supabase Project URL                                   | Config |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase Publishable key                               | Config |
| `SUPABASE_SECRET_KEY`      | Supabase Secret key                                    | Secret |
| `SUPABASE_STORAGE_BUCKET`  | `condition-photos`                                     | Config |
| `CRON_SECRET`              | 16자 이상의 임의 문자열                                | Secret |

Mac에서 `openssl rand -hex 32`로 `CRON_SECRET` 값을 만들 수 있다. 이 값은 Vercel이 예약 정리 요청에 Bearer 토큰으로 보낸다. 값이 없으면 로그인 API는 작동하지만 예약 정리 경로는 활성화되지 않는다. [예약 요청 보호 방법](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)을 참고한다. **로컬 `.env`를 그대로 Vercel에 일괄 등록하지 않는다.** 그 파일의 `DATABASE_URL`은 직접 연결 URL이므로 Vercel에는 풀링 URL로 바꿔 넣는다.

`NODE_ENV=production`을 수동 환경 변수로 추가하지 않는다. 함수 진입 코드가 운영 설정을 명시적으로 적용한다. 별도의 Start Command나 배포 중 `db:migrate` 명령도 설정하지 않는다.

설정 후 Deploy를 실행한다. 배포가 끝나면 **Domains**에 나온 실제 Production 주소를 기록한다. 예정한 주소와 다르면 Vercel의 `APP_URL`을 실제 주소로 수정하고 다시 배포한다. Vercel 환경 변수의 변경은 이전 배포에 소급 적용되지 않는다.

## 7. Supabase에 실제 배포 주소를 등록한다

Supabase 프로젝트의 **Authentication → URL Configuration**에서 다음처럼 설정한다. [리디렉션 URL 설정 문서](https://supabase.com/docs/guides/auth/redirect-urls)를 참고한다.

```text
Site URL:
https://your-project.vercel.app

Redirect URLs:
https://your-project.vercel.app/auth/callback
https://your-project.vercel.app/reset-password
```

`your-project.vercel.app`은 6단계에서 확인한 **실제 주소**로 모두 바꾼다. 코드는 회원가입 확인 링크에 `/auth/callback`, 비밀번호 재설정 링크에 `/reset-password`를 사용한다. 확인 메일의 링크가 다른 주소로 열리면 Site URL, 허용 URL, Vercel `APP_URL`을 함께 대조한다.

## 8. 배포 결과를 확인한다

Mac 터미널에서 실제 주소로 실행한다.

```bash
curl -i https://your-project.vercel.app/api/health
curl -i https://your-project.vercel.app/api/config
```

첫 요청은 HTTP 200과 `{"status":"ok"}`가 나와야 한다. 둘째 요청은 HTTP 200이고 JSON의 `authMode`가 `supabase`여야 한다. 배포용 코드에서는 로컬 데모 계정 `jordan@example.com / demo-pass-123`을 사용하지 않는다.

화면에서도 아래 순서로 확인한다.

1. 허용된 시험 이메일로 회원가입한다. 확인 메일의 링크로 돌아와 로그인한다. 비밀번호 재설정도 시험한다.
2. 새 기록을 만들고 방과 항목을 확인한다. 점검 상태와 메모를 저장한다.
3. JPEG·PNG·WebP 사진을 업로드해 화면에 다시 표시되는지 확인한다. 한 파일의 제한은 **4 MB = 4,000,000바이트**이다. Vercel 함수의 기본 요청 본문 한도가 4.5 MB이므로 이보다 큰 업로드를 허용하지 않는다. [함수 본문·응답 한도](https://vercel.com/docs/functions/limitations)를 참고한다.
4. 보고서를 완료하고 공유 링크를 새 비공개 창에서 연다. 링크를 취소한 뒤에는 보고서와 사진에 다시 접근할 수 없어야 한다.
5. `/login`, `/stays`, 보고서 화면 주소를 주소창에 직접 입력하고 새로고침한다. 데스크톱·모바일 너비와 인쇄 미리보기도 확인한다.

`vercel.json`은 `/api/cron/cleanup`을 하루 한 번 호출한다. 브라우저에서 인증 없이 이 주소를 열면 **401이 정상**이다. Vercel의 **Observability → Schedules → Cron Jobs**에서 등록 여부와 실행 기록을 확인한다. 실패 시 [Vercel 함수 로그](https://vercel.com/docs/functions/logs)를 본다. 이 정리는 삭제·실패 사진의 남은 파일을 다시 처리한다. [Cron Job 관리 문서](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)에 실행 기록 위치가 나와 있다.

## 오류가 나면 먼저 확인할 곳

| 증상                                                              | 먼저 확인할 내용                                                                                                                                                       |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`가 엔진 버전으로 실패                                     | `node --version`이 24.15 이상인 24.x인지 확인한다                                                                                                                      |
| Vercel 빌드에서 파일을 찾지 못함                                  | Root Directory가 저장소 루트인지, `vercel.json`과 `package-lock.json`이 푸시됐는지 확인한다                                                                            |
| 함수 로그에서 `@rental-record/contracts/src/index.ts`를 찾지 못함 | API의 공통 계약 모듈 상대 경로 import가 포함된 최신 코드를 배포한다                                                                                                    |
| `/api/health` 또는 `/api/config`가 500                            | Vercel [함수 로그](https://vercel.com/docs/functions/logs)의 첫 오류를 확인한다. 환경 변수 이름·적용 환경·새 배포 여부, Supabase 비공개 버킷, Neon 풀링 URL을 대조한다 |
| `/api/config`가 `demo`이거나 함수가 시작하지 않음                 | Vercel `APP_MODE=supabase`, 모든 필수 환경 변수, 새 배포 여부를 확인한다                                                                                               |
| 요청이 403으로 거절됨                                             | Vercel의 `APP_URL`이 실제 접속 주소와 정확히 같은지 확인한다                                                                                                           |
| 확인 메일이 오지 않음                                             | Supabase 기본 SMTP의 팀 주소 제한과 [메일 설정](https://supabase.com/docs/guides/auth/auth-smtp)을 확인한다                                                            |
| 사진 업로드가 413                                                 | 파일이 4,000,000바이트 이하인지, 새 코드가 배포됐는지 확인한다                                                                                                         |
| 화면 주소를 새로고침하면 404                                      | `vercel.json`이 푸시됐는지, Vercel Root Directory와 Output Directory가 맞는지 확인한다                                                                                 |
| 정리 경로가 401                                                   | 직접 열었다면 정상이다. 예약 실행도 401이면 `CRON_SECRET`과 새 배포 상태를 확인한다                                                                                    |

운영 데이터의 복구에는 Neon 데이터베이스와 Supabase 비공개 버킷이 모두 필요하다. 보고서에는 사진 파일 자체가 아닌 사진 참조가 저장된다. [프로젝트 설정·운영 안내](SETUP.md)의 백업 절차도 확인한다.
