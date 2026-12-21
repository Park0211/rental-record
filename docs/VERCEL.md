# Vercel, Neon, Supabase 배포

이 배포에서는 Vercel이 웹과 API를 실행한다. Neon은 앱의 PostgreSQL 데이터베이스이고, Supabase는 이메일 로그인과 비공개 사진 저장에만 사용한다. Supabase 데이터베이스에 앱 테이블을 만들지 않는다.

## 1. 로컬 코드 확인

프로젝트 루트(`package.json`이 있는 폴더)에서 Node.js 24.15 이상인 24.x 버전을 사용한다. 학생 컴퓨터의 24.4.1은 잠금 파일의 일부 의존성 요구 버전보다 낮다.

```bash
node --version
npm ci
npm run format:check
npm run check
npx playwright install chromium
npm run test:e2e
```

`npm ci`가 완료되고 검사 명령이 성공하는지 먼저 확인한다. E2E는 Chromium을 설치한 뒤 실행한다. 호스팅 계정이 필요한 회원가입·메일·사진 저장 검사는 배포 후에 확인한다.

## 2. Neon과 Supabase 준비

Neon에서 PostgreSQL 데이터베이스를 만든다. 연결 화면에서 **직접 연결 URL**과 호스트에 `-pooler`가 들어간 **풀링 URL**을 각각 복사한다. 직접 URL은 한 번 실행할 마이그레이션에, 풀링 URL은 Vercel 함수의 `DATABASE_URL`에 사용한다. 비밀번호에 특수 문자가 있으면 URL 인코딩된 연결 문자열을 사용한다.

Supabase 프로젝트에서 이메일 인증을 켠다. Storage에 `condition-photos` 버킷을 **Private**으로 만든다. Project URL, anon key, service role key를 준비한다. 이 프로젝트는 서버에서만 service role key로 버킷에 접근하고, 사진마다 앱의 접근 권한을 검사한다. 공개 버킷이나 브라우저 직접 접근 정책을 만들지 않는다.

## 3. Neon 마이그레이션

학생 컴퓨터의 프로젝트 루트에 Git에 포함되지 않는 `.env`를 만든다. `APP_URL`에는 사용할 Vercel의 HTTPS 주소를 넣는다. 주소가 나중에 바뀌면 Vercel 환경 변수와 Supabase 리디렉션 설정도 같은 주소로 맞춘다.

```dotenv
APP_MODE=supabase
APP_URL=https://your-project.vercel.app
DATABASE_URL=postgresql://USER:PASSWORD@NEON-DIRECT-HOST/DBNAME?sslmode=require
DATABASE_SSL=true
SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
SUPABASE_STORAGE_BUCKET=condition-photos
```

```bash
npm run db:migrate
```

성공하면 `Database migrations applied.`가 출력된다. 이 명령은 **Neon 직접 연결 URL**로 한 번 실행한다. `npm run db:seed`는 로컬 데모 전용이므로 운영 데이터베이스에는 실행하지 않는다. `.env`와 키를 Git이나 학생용 ZIP에 넣지 않는다.

## 4. Vercel 프로젝트 설정

GitHub 저장소를 Vercel에 연결하고 Root Directory를 저장소 루트로 둔다. Node.js 버전은 **24.x**로 설정한다. 저장소의 `vercel.json`이 `npm ci`, `npm run build`, 출력 폴더 `dist/web`, API 함수 라우팅, 화면 새로고침 주소 처리, 매일 정리 실행을 정의한다. Vercel 화면에서 값이 필요하면 Build Command는 `npm run build`, Output Directory는 `dist/web`로 맞춘다.

Production 환경 변수에 아래 값을 등록한다. `.env`와 달리 `DATABASE_URL`에는 **Neon 풀링 URL**을 넣는다.

| 변수                        | 값                                               |
| --------------------------- | ------------------------------------------------ |
| `APP_MODE`                  | `supabase`                                       |
| `APP_URL`                   | 실제 `https://...vercel.app` 주소, 끝에 `/` 없음 |
| `DATABASE_URL`              | Neon 풀링 URL (`-pooler` 호스트)                 |
| `DATABASE_SSL`              | `true`                                           |
| `SUPABASE_URL`              | Supabase Project URL                             |
| `SUPABASE_ANON_KEY`         | Supabase anon key                                |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key                        |
| `SUPABASE_STORAGE_BUCKET`   | `condition-photos`                               |
| `CRON_SECRET`               | 16자 이상의 임의 문자열                          |

`CRON_SECRET`은 Mac에서 `openssl rand -hex 32`로 만들 수 있다. DB URL, service role key, cron secret은 Vercel의 비밀 환경 변수로 저장한다. `NODE_ENV=production`은 수동으로 추가하지 않는다. 함수 진입 파일이 운영 설정을 명시적으로 적용한다.

Supabase Auth의 Site URL을 배포 주소로 설정한다. 허용된 Redirect URLs에 다음 주소를 등록한다.

```text
https://your-project.vercel.app/auth/callback
https://your-project.vercel.app/reset-password
```

그다음 Vercel 배포를 실행한다. 별도의 Vercel 시작 명령이나 배포 중 마이그레이션 명령은 설정하지 않는다.

## 5. 배포 후 확인

다음 두 주소의 응답을 확인한다.

```bash
curl -i https://your-project.vercel.app/api/health
curl -i https://your-project.vercel.app/api/config
```

첫 응답은 HTTP 200과 `{"status":"ok"}`, 둘째 응답의 `authMode`는 `supabase`여야 한다. 이어서 회원가입·확인 메일·로그인·비밀번호 재설정, 기록 생성, 4 MB 이하 사진 업로드와 표시, 보고서 공유와 링크 취소를 확인한다. `/login`, `/stays`, 보고서 주소를 주소창에 직접 입력하고 새로고침해도 화면이 열려야 한다. 데스크톱과 모바일 화면, 인쇄 미리보기도 확인한다.

Vercel은 서버를 상시 실행하지 않는다. `vercel.json`은 `/api/cron/cleanup`을 하루 한 번 호출한다. 이 경로는 `CRON_SECRET`의 Bearer 토큰이 없으면 401을 반환한다. Vercel의 Schedules/Cron Jobs 실행 기록에서 성공 여부를 확인한다. 정리에 실패가 남으면 503이 반환되고 다음 실행에서 재시도한다.

코드 반영과 검증이 끝난 뒤 Git 작업은 별도 단계로 진행한다. 커밋 메시지 예시는 `chore(deploy): prepare Vercel, Neon, and Supabase hosting`이다.
