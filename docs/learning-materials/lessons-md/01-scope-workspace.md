# 01. 요구사항을 설치 가능한 작업공간으로 옮기기

기준 커밋: `docs: define the rental record MVP`, `chore: bootstrap the TypeScript workspace`

Rental Record에서 사용자는 입주할 때 방별 상태를 기록하고, 퇴거할 때 같은 항목을 다시 점검한다. 완료한 보고서는 나중에 초안을 고쳐도 바뀌지 않아야 하고, 공유 링크로는 보고서 한 개만 읽을 수 있어야 한다. 화면부터 만들면 이런 규칙이 화면·API·저장소에 제각각 구현되기 쉽다. 그래서 사용자의 동작과 완료 조건을 먼저 문서로 정하고, 그 규칙을 구현할 작업공간을 준비한다.

이 회차의 작업은 커밋 두 개로 나뉜다. 첫 커밋에서는 제품 명세를 작성한다. 두 번째 커밋에서는 npm workspace와 검사 도구를 설정하고 의존성을 설치한다. **아직 API 서버, 화면, 테스트 사례는 없다.**

## 먼저 무엇을 만들지 정한다

빈 연습 폴더에서 시작한다면 그 폴더에서 `git init -b main`을 한 번 실행한다. 이미 Git 저장소인 학생 폴더라면 다시 초기화하지 않는다. 이후 프로젝트 루트는 이 폴더를 가리킨다. macOS 터미널에서 `mkdir -p docs`를 실행해 명세 폴더를 만든다.

프로젝트 루트에 `docs/PROJECT_SPEC.md`를 만든다. 실제 첫 커밋의 명세는 25개 절, 473줄이다. 아래 블록은 그중 핵심 결정만 추린 **실습용 축약 명세 전체 파일**이다. 원본을 그대로 옮긴 것이 아니므로 원본과 줄 단위로 비교하지 않는다.

```markdown
# Rental Record Project Specification

## Product goal

Renters record a home's condition room by room at move-in and move-out.
The app preserves observations and dates; it does not decide who caused damage.

## Version-one scope

- An owner creates a rental record with an address, time zone, rooms, and checklist items.
- Each move-in or move-out item keeps a condition, notes, and private photos.
- Completing an inspection creates an immutable, numbered report.
- Move-out compares against a completed move-in report.
- A link grants read-only access to one report and can expire or be revoked.
- Demo mode runs locally; hosted mode uses PostgreSQL and Supabase.

## Main user journey

1. Sign in and create a rental record.
2. Review rooms and checklist items.
3. Record move-in observations and complete a report.
4. Reopen the inspection, correct an observation, and complete a new version.
5. Record move-out observations and compare both visits.
6. Share one completed report, then revoke the link.

## Boundaries

- The API checks ownership for protected reads and writes.
- Shared visitors cannot edit records or read other reports and drafts.
- The browser does not receive direct access to the database or private photo storage.
- Version one does not make legal conclusions or estimate repair costs.

## Acceptance criteria

- Older completed reports keep their original notes and photos after a correction.
- A stale edit cannot overwrite newer work from another tab.
- A revoked link stops both report and photo access.
- A fresh Node.js 24 installation can run npm ci before the app is built.
```

명세는 사용자 여정 → 경계 → 완료 조건 순서로 쓴다. 사용자가 할 동작이 정해져야 막아야 할 접근과 끝났다고 판단할 기준을 쓸 수 있고, 그 기준이 있어야 저장 방식과 테스트 대상을 정할 수 있다. 예를 들어 완료 조건의 “Older completed reports keep their original notes and photos after a correction.”은 뒤 회차에서 불변 보고서와 버전 테스트를 만드는 근거가 된다. 이 명세는 기능의 기준일 뿐이고, 이 단계에서는 화면이나 SQL을 만들지 않는다.

첫 커밋의 부모는 없다. 변경 파일은 다음과 같다.

| 기준 커밋                            | 추가                   | 수정 | 삭제 |
| ------------------------------------ | ---------------------- | ---- | ---- |
| `docs: define the rental record MVP` | `docs/PROJECT_SPEC.md` | 없음 | 없음 |

작성한 명세에서 이전 보고서 보존, 한 보고서만 공유, 다른 탭의 오래된 저장 거부에 해당하는 문장을 각각 찾을 수 있으면 첫 단계가 끝난다.

명세를 확인한 뒤 프로젝트 루트에서 첫 커밋을 만든다. `git diff --cached --check`는 스테이징한 변경, 즉 `git add`로 커밋에 넣기로 한 변경에 줄 끝 공백 같은 공백 오류가 있으면 알려 준다.

```sh
git add docs/PROJECT_SPEC.md
git diff --cached --check
git commit -m "docs: define the rental record MVP"
```

## 작업공간의 경계를 그린다

두 번째 커밋은 루트와 세 workspace를 만든다. npm workspace는 한 저장소 안의 여러 패키지를 루트에서 한 번의 `npm install`로 함께 설치하고, 패키지끼리는 레지스트리에서 내려받지 않고 바로 연결하는 기능이다. 레지스트리는 npm 패키지를 내려받는 공개 서버이다. `apps/api`는 권한과 저장을 다룰 서버, `apps/web`은 사용자가 조작할 화면, `packages/contracts`는 두 앱이 함께 읽을 타입과 입력 규칙을 담는다. 아직 세 폴더의 업무 코드는 없다. 공유 규칙을 별도 패키지에 두면 다음 회차에서 서버와 브라우저가 같은 조건 이름과 입력 스키마를 사용할 수 있다.

프로젝트 루트에서 `mkdir -p apps/api apps/web packages/contracts`를 실행해 아래 세 폴더를 만든다. Git은 빈 폴더를 추적하지 않으므로 이어서 각 폴더에 `package.json`을 작성한다.

```text
apps/api/
apps/web/
packages/contracts/
```

먼저 프로젝트 루트의 `package.json`을 작성한다. 의존성 버전은 이 커밋에 고정된 값을 그대로 쓴다. 뒤에서 실행할 `npm install`이 이 선언을 읽고 잠금 파일을 만든다. 잠금 파일 `package-lock.json`은 실제로 설치한 모든 패키지의 정확한 버전을 기록해, 다른 컴퓨터에서도 같은 버전을 설치하게 하는 파일이다.

**`package.json` — 전체 파일**

```json
{
  "name": "rental-record",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=24.0.0 <25"
  },
  "workspaces": [
    "apps/*",
    "packages/*"
  ],
  "scripts": {
    "dev": "concurrently -k -n api,web \"npm run dev:api\" \"npm run dev:web\"",
    "dev:api": "node --import tsx --watch apps/api/src/server.ts",
    "dev:web": "vite --config apps/web/vite.config.ts --host 127.0.0.1",
    "typecheck": "tsc --noEmit -p apps/api/tsconfig.json && tsc --noEmit -p apps/web/tsconfig.json && tsc --noEmit -p tsconfig.tests.json",
    "lint": "eslint .",
    "test": "vitest run",
    "test:api": "vitest run tests/api",
    "test:e2e": "playwright test",
    "build": "npm run typecheck && node scripts/build.mjs",
    "start": "node dist/server.js",
    "db:migrate": "node --import tsx scripts/migrate.ts",
    "db:seed": "node --import tsx scripts/seed.ts",
    "cleanup": "node --import tsx scripts/cleanup.ts",
    "check": "npm run typecheck && npm run lint && npm test && npm run build",
    "format": "prettier --write .",
    "format:check": "prettier --check ."
  },
  "dependencies": {
    "@electric-sql/pglite": "0.5.12",
    "@hookform/resolvers": "6.0.1",
    "@supabase/supabase-js": "2.118.0",
    "@tanstack/react-query": "5.105.0",
    "dotenv": "18.0.9",
    "express": "5.3.0",
    "express-rate-limit": "8.7.1",
    "helmet": "8.3.0",
    "multer": "2.5.0",
    "pg": "8.23.1",
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "react-hook-form": "7.91.0",
    "react-router-dom": "7.18.5",
    "sharp": "0.35.5",
    "zod": "4.6.7"
  },
  "devDependencies": {
    "@eslint/js": "10.0.1",
    "@playwright/test": "1.56.1",
    "@testing-library/jest-dom": "7.0.1",
    "@testing-library/react": "16.3.3",
    "@testing-library/user-event": "14.6.8",
    "@types/express": "5.0.6",
    "@types/multer": "2.3.0",
    "@types/node": "24.19.2",
    "@types/pg": "8.23.1",
    "@types/react": "19.3.0",
    "@types/react-dom": "19.3.0",
    "@types/supertest": "7.2.1",
    "@vitejs/plugin-react": "6.1.2",
    "concurrently": "10.0.6",
    "esbuild": "0.28.2",
    "eslint": "10.13.0",
    "globals": "17.13.0",
    "jsdom": "30.1.3",
    "prettier": "3.9.10",
    "supertest": "7.3.1",
    "tsx": "4.23.15",
    "typescript": "6.0.3",
    "typescript-eslint": "8.72.1",
    "vite": "8.3.5",
    "vitest": "5.0.5"
  }
}
```

`package.json`은 JSON 형식, 즉 `{ "이름": 값 }` 모양으로 데이터를 적는 텍스트 파일이다. `"private": true`는 루트 프로젝트를 npm 패키지로 공개하지 않겠다는 설정이다. `"type": "module"`은 이 폴더의 `.js` 파일을 `import`·`export` 문법의 ES 모듈로 읽게 한다. 그래서 아래 `eslint.config.js`도 `import`를 쓸 수 있다. `engines`의 `>=24.0.0 <25`는 Node.js 24만 허용한다는 범위이다. `"workspaces": ["apps/*", "packages/*"]`에서 `*`는 바로 아래의 각 패키지 폴더를 가리킨다. 예를 들어 `apps/api/package.json`은 한 workspace가 된다. `scripts`의 왼쪽 이름은 `npm run` 뒤에 쓰는 명령 이름이고, 오른쪽 문자열은 실행할 명령이다. `typecheck`는 API·웹·테스트용 설정 파일 세 개를 차례로 `tsc --noEmit`으로 검사하며, `&&`는 앞 검사가 성공해야 다음 검사를 실행한다는 뜻이다. `check`도 같은 방식으로 타입 검사 → ESLint → Vitest → 빌드를 이어서 실행한다. `dev:api`의 `--import tsx`는 TypeScript 파일을 미리 빌드하지 않고 Node.js로 바로 실행하게 하고, `--watch`는 파일이 바뀌면 서버를 다시 시작한다. `dev`는 `concurrently`로 `dev:api`와 `dev:web`을 한 터미널에서 함께 띄운다. `-n api,web`은 두 출력 줄 앞에 붙일 이름이고, `-k`는 한쪽이 끝나면 다른 쪽도 끝낸다. JSON 문자열 안에 따옴표를 넣을 때는 `dev` 명령처럼 `\"`로 이스케이프한다. 이스케이프는 따옴표 앞에 `\`를 붙여 문자열의 끝이 아니라 글자 하나라고 표시하는 일이다.

`dependencies`에는 실행 중인 앱이 사용할 패키지를, `devDependencies`에는 빌드·검사·개발에 쓸 도구를 선언한다. 이 목록에서 `express`는 API 서버, `react`·`react-dom`·`react-router-dom`은 화면과 주소 이동, `pg`와 `@electric-sql/pglite`는 PostgreSQL 연결, `zod`는 입력 검사, `multer`·`sharp`는 사진 업로드와 변환에 쓰인다. 도구 쪽에서 `typescript`의 `tsc`는 타입 오류를 찾고, `vite`는 브라우저 화면의 개발 서버와 빌드를, `vitest`는 단위·통합 테스트를, `eslint`는 코드 규칙 검사를, `prettier`는 코드 모양 정리를, `@playwright/test`는 실제 브라우저를 조작하는 테스트를 맡는다. 각 패키지는 처음 쓰는 회차에서 다시 설명한다. 의존성을 미리 선언했다고 해서 `dev`, `test:e2e`, `build` 명령을 지금 실행할 수 있는 것은 아니다. 각 명령이 참조하는 `apps/api/src/server.ts`, `playwright.config.ts`, `scripts/build.mjs`는 아직 없다. `db:migrate`, `db:seed`, `cleanup`이 실행할 `scripts/migrate.ts`, `scripts/seed.ts`, `scripts/cleanup.ts`도 03회차와 09회차에서 차례로 만든다.

세 workspace의 `package.json`을 다음 경로에 각각 **전체 파일**로 작성한다.

**`apps/api/package.json` — 전체 파일**

```json
{
  "name": "@rental-record/api",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "dependencies": {
    "@rental-record/contracts": "*"
  }
}
```

**`apps/web/package.json` — 전체 파일**

```json
{
  "name": "@rental-record/web",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "dependencies": {
    "@rental-record/contracts": "*"
  }
}
```

**`packages/contracts/package.json` — 전체 파일**

```json
{
  "name": "@rental-record/contracts",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts"
  }
}
```

두 앱의 `"@rental-record/contracts": "*"`는 같은 작업공간의 계약 패키지에 의존한다는 선언이다. npm은 설치할 때 이 관계를 레지스트리 다운로드가 아닌 workspace 링크로 기록한다. 계약 패키지의 `exports`는 다른 코드가 `@rental-record/contracts`를 가져오면 `src/index.ts`를 내준다고 선언한다. 그 파일은 다음 회차에서 작성한다.

## TypeScript와 실행 도구의 자리를 만든다

API·웹·테스트 설정이 모두 `extends`로 공통 기준 파일을 가리키므로 `tsconfig.base.json`을 먼저 작성한다. 아래 네 블록은 표시된 경로의 **전체 파일**이다.

**`tsconfig.base.json` — 전체 파일**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "forceConsistentCasingInFileNames": true,
    "noEmit": true
  }
}
```

**`apps/api/tsconfig.json` — 전체 파일**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "../../packages/contracts/src", "../../scripts/*.ts"]
}
```

**`apps/web/tsconfig.json` — 전체 파일**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "jsx": "react-jsx",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client"]
  },
  "include": ["src", "vite.config.ts", "../../packages/contracts/src"]
}
```

**`tsconfig.tests.json` — 전체 파일**

```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "jsx": "react-jsx",
    "lib": ["ES2022", "DOM"],
    "types": ["node", "vitest/globals"]
  },
  "include": ["tests", "vitest.config.ts", "playwright.config.ts"]
}
```

`extends`는 공통 설정을 가져온 뒤 해당 폴더의 옵션을 덧씌운다. 예를 들어 `apps/web/tsconfig.json`의 `lib`는 기준 파일의 `["ES2022"]`를 대신한다. `strict: true`는 모호한 타입을 더 엄격히 검사하고, `noEmit: true`는 `tsc`가 JavaScript 파일을 만들지 않고 검사만 하게 한다. `apps/web/tsconfig.json`의 `jsx: "react-jsx"`와 DOM 라이브러리는 뒤에서 작성할 React 화면을 위한 타입 기준이다. DOM은 브라우저가 화면의 HTML 요소를 JavaScript 객체로 다루게 해 주는 기능이다. `include`는 검사할 경로를 지정하지만, 아직 존재하지 않는 `src`나 `tests`를 만들어 주지는 않는다.

웹 개발 서버와 단위 테스트의 설정은 다음 두 **전체 파일**이다.

**`apps/web/vite.config.ts` — 전체 파일**

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
  build: { outDir: '../../dist/web', emptyOutDir: true, sourcemap: false },
});
```

**`vitest.config.ts` — 전체 파일**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    restoreMocks: true,
  },
});
```

`import { defineConfig } from 'vite'`는 다른 패키지가 내보낸 이름을 가져오는 문장이고, `export default defineConfig({...})`는 이 파일이 대표로 내보내는 값을 정한다. Vite와 Vitest는 설정 파일의 이 기본 내보내기를 읽는다. Vite의 `root`는 `new URL('.', import.meta.url)`로 이 설정 파일이 있는 `apps/web` 폴더를 가리킨다. `import.meta.url`은 지금 실행 중인 파일의 `file://` 주소이고, `new URL('.', ...)`은 그 파일이 들어 있는 폴더의 주소를 만든다. `fileURLToPath`는 `file:///work/apps/web/` 같은 주소를 `/work/apps/web/` 같은 일반 경로로 바꾼다. `server.proxy`의 `'/api'`는 개발 중 웹 서버가 `/api`로 시작하는 요청을 `127.0.0.1:3001`로 넘긴다는 설정이다. 이 시점에는 넘겨받을 API 서버가 없다. `build.outDir`은 웹 빌드 결과를 프로젝트 루트의 `dist/web`에 둔다. Vitest의 `include`는 나중에 생길 `tests/**/*.test.ts`를 찾도록 정하고, `exclude`의 `tests/e2e/**`는 15회차의 Playwright 테스트를 Vitest가 실행하지 않게 한다. `fileParallelism: false`는 테스트 파일을 동시에 돌리지 않고 하나씩 실행한다. `testTimeout`과 `hookTimeout`은 사례와 `beforeAll` 같은 준비 함수의 제한 시간을 각각 30초, 60초로 정한다. `30_000`의 `_`는 읽기 쉽게 넣은 자릿수 구분 기호라 30000밀리초와 같다. `restoreMocks: true`는 사례마다 `vi.spyOn`으로 바꾼 함수를 원래 구현으로 되돌린다. `vi.spyOn`은 기존 함수의 호출을 지켜보거나 테스트용 동작으로 바꾸는 Vitest 기능이다. 아직 테스트 파일이 없으므로 지금 `npm test`를 통과 명령으로 사용하지 않는다.

코드 검사(ESLint), 포맷(Prettier), Git과 npm의 동작 설정도 이 커밋에 들어간다. 다음 블록은 모두 **전체 파일**이다.

**`eslint.config.js` — 전체 파일**

```js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', '.data/**', 'playwright-report/**', 'test-results/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
```

**`.prettierrc.json` — 전체 파일**

```json
{
  "printWidth": 100,
  "tabWidth": 2,
  "singleQuote": true,
  "trailingComma": "all",
  "semi": true,
  "endOfLine": "lf",
  "proseWrap": "preserve"
}
```

**`.prettierignore` — 전체 파일**

```text
node_modules
dist
.data
test-results
playwright-report
coverage
package-lock.json
```

**`.gitignore` — 전체 파일**

```gitignore
node_modules/
dist/
.data/
.env
.env.local
coverage/
playwright-report/
test-results/
*.log
.DS_Store
```

**`.gitattributes` — 전체 파일**

```text
* text=auto eol=lf
*.webp binary
*.png binary
*.jpg binary
```

**`.npmrc` — 전체 파일**

```ini
save-exact=true
engine-strict=true
```

ESLint 설정의 `ignores`는 빌드 결과·설치물·로컬 데이터·테스트 보고서를 검사에서 뺀다. `...tseslint.configs.recommended`의 `...`는 펼침 문법으로, 배열에 든 여러 설정을 하나씩 풀어 인자로 넘긴다. 객체 안에 쓰면 속성을 합친다. 예를 들어 `{ ...{ a: 1 }, ...{ b: 2 } }`는 `{ a: 1, b: 2 }`이므로, `{ ...globals.node, ...globals.browser }`는 두 전역 이름 목록을 합친 객체이다. `globals.node`와 `globals.browser`는 서버 코드와 화면 코드의 전역 이름을 모두 알려 준다. `argsIgnorePattern: '^_'`와 `varsIgnorePattern: '^_'`는 `_`로 시작하는 매개변수와 변수를 쓰지 않아도 오류로 보지 않는다는 뜻이다. 04회차 `errorHandler`의 `_req`, `_next`가 이 규칙에 기대는 예이다.

`.gitignore`는 Git에 넣지 않을 설치물과 로컬 데이터를, `.prettierignore`는 포맷 검사에서 뺄 경로를 지정한다. 예를 들어 `package-lock.json`은 npm이 관리하는 큰 생성 파일이라 Prettier 검사에서는 빼지만, 같은 설치를 재현하는 데 필요하므로 Git에는 추가한다. `.gitattributes`의 `* text=auto eol=lf`는 Windows에서 작업해도 텍스트 파일의 줄 끝을 LF로 저장소에 넣게 하고, 이미지 확장자는 `binary`로 지정해 줄 끝 변환 대상에서 뺀다. LF는 줄바꿈 문자 하나이고, Windows는 보통 CR과 LF 두 글자로 줄을 바꾼다. `.npmrc`의 `engine-strict=true`는 설치할 때 `package.json`의 Node 24 요구 범위를 검사하고, `save-exact=true`는 새로 설치하는 패키지 버전을 `^` 없이 정확한 값으로 기록한다.

## 의존성을 설치하고 잠금 파일을 확인한다

아래 명령은 **프로젝트 루트**에서 Node.js 24로 실행한다. API 서버, DB, 환경 변수는 아직 필요 없다.

```sh
node --version
npm --version
npm install
```

`node --version`의 예상 결과는 `v24.x`이다. `npm install`은 선언한 의존성을 설치하고 루트에 `package-lock.json`을 생성한다. 잠금 파일은 손으로 작성하지 않는다. 생성된 파일의 앞부분에는 형식 버전 `lockfileVersion`이 있고, `packages`에는 루트와 각 workspace가 기록된다. `node_modules/@rental-record/api` 같은 항목은 로컬 workspace 링크를 가리킨다. 루트에 `node_modules` 폴더와 `package-lock.json`이 생겼는지 확인한다.

잠금 파일이 생긴 뒤 같은 루트에서 다음 명령으로 깨끗한 설치를 한 번 확인한다.

```sh
npm ci
```

`npm ci`는 **기존 잠금 파일이 있어야** 실행되고, `package.json`의 선언과 잠금 파일이 맞지 않으면 잠금 파일을 고치지 않고 실패한다. 기존 `node_modules`가 있으면 지우고 다시 설치한다. 예상 결과는 종료 코드 0이며, `package-lock.json`은 바뀌지 않는다. 다른 컴퓨터에서 이 커밋을 받은 학생은 `npm install`로 잠금 파일을 다시 만들지 않고 `npm ci`부터 실행한다. 두 명령의 차이는 [npm 공식 문서](https://docs.npmjs.com/cli/commands/npm-ci/)에도 나온다.

`npm run dev`, `npm test`, `npm run test:e2e`, `npm run build`는 아직 확인 명령으로 쓰지 않는다. 서버·테스트·빌드의 진입 파일이 뒤 회차에서 추가되기 때문이다. 브라우저로 확인할 화면도 아직 없다.

## 커밋 경계에서 확인한다

두 번째 커밋의 변경 파일은 다음과 같다. `package-lock.json`은 설치가 생성한 파일이며, 나머지는 위에서 작성한 설정 파일이다.

| 기준 커밋                                   | 추가                                                                                                                            | 수정 | 삭제 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---- | ---- |
| `chore: bootstrap the TypeScript workspace` | `package.json`, `package-lock.json`, `.npmrc`, `.gitignore`, `.gitattributes`, `.prettierrc.json`, `.prettierignore`            | 없음 | 없음 |
| `chore: bootstrap the TypeScript workspace` | `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vite.config.ts` | 없음 | 없음 |
| `chore: bootstrap the TypeScript workspace` | `packages/contracts/package.json`, `tsconfig.base.json`, `tsconfig.tests.json`, `vitest.config.ts`, `eslint.config.js`          | 없음 | 없음 |

`npm ci`까지 확인했으면 프로젝트 루트에서 두 번째 커밋을 만든다.

```sh
git add .gitattributes .gitignore .npmrc .prettierignore .prettierrc.json apps packages eslint.config.js package-lock.json package.json tsconfig.base.json tsconfig.tests.json vitest.config.ts
git diff --cached --check
git commit -m "chore: bootstrap the TypeScript workspace"
```

두 커밋 메시지는 기준 커밋의 메시지와 같다. 이 학습 경로의 첫 푸시는 API 통합 검증을 마친 10회차 뒤에 하므로 지금은 푸시하지 않는다.

다음 회차에서 `packages/contracts/src/index.ts`와 계약 테스트를 추가하면, 여기서 정한 workspace 경계와 검사 설정이 처음으로 실제 코드에 적용된다.
