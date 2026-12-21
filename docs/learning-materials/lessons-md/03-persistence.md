# 03. 기록 규칙을 SQL에 저장하고 실행하기

기준 커밋: `feat(db): add the rental record schema`, `feat(runtime): add database and photo storage adapters`

앞 회차의 계약은 `Condition`, `RoomType`, 입력 스키마처럼 프로그램이 사용하는 뜻을 정했다. 이제 기록을 저장할 때도 그 관계가 깨지지 않게 해야 한다. 예를 들어 DB가 다른 기록에 속한 방을 체크리스트 항목에 연결하거나 같은 점검을 같은 버전으로 두 번 완료하는 일을 허용하면, 화면의 검사만으로는 데이터를 지킬 수 없다. 그래서 SQL 제약을 먼저 만들고, 그 SQL을 로컬 PGlite나 PostgreSQL에서 실행할 어댑터를 연결한다. 어댑터는 서로 다른 대상을 같은 함수 이름으로 다룰 수 있게 감싸는 코드이다. PostgreSQL은 이 프로젝트가 데이터를 저장하는 관계형 DB, 즉 데이터를 표로 저장하고 표끼리 연결해 다루는 DB이다. PGlite는 PostgreSQL을 WebAssembly(브라우저와 Node.js에서 실행할 수 있는 이진 코드 형식)로 옮긴 라이브러리이다. 별도 DB 서버를 설치하지 않고 Node.js 프로세스 안에서 같은 SQL을 실행하며, 데이터는 지정한 폴더에 파일로 남긴다. Supabase는 PostgreSQL DB와 파일 저장소, 로그인을 함께 제공하는 호스팅 서비스이다. 로컬 실습은 PGlite를 쓰는 데모 모드로 하고, Supabase 모드는 배포할 때 쓴다.

작업은 커밋 두 개로 나뉜다. 첫 커밋에는 `db/migrations/001_initial.sql` **한 파일만** 추가한다. 두 번째 커밋에서 설정·DB·사진 저장 어댑터와 실행 명령을 추가한다. 마이그레이션은 DB의 테이블 구조를 만들거나 바꾸는 SQL 파일이다. 파일 이름 앞의 번호 순서대로 한 번씩 적용하고, 적용한 파일을 기록해 두면 어느 컴퓨터의 DB든 같은 구조로 맞출 수 있다. 첫 커밋 시점에는 마이그레이션 명령 파일이 없으므로 SQL을 실행했다고 기록하지 않는다.

## 기록에서 사진까지 참조 관계를 정한다

SQL의 스키마는 DB 안에서 테이블을 묶는 이름 공간이다. 앞 회차의 Zod 스키마와는 다른 뜻이며, 이 파일의 테이블은 모두 `app` 스키마에 들어간다. 프로젝트 루트에서 `mkdir -p db/migrations`를 실행하고 아래 세 SQL 블록을 **하나의 `001_initial.sql` 파일에 순서대로** 작성한다. 세 블록을 이어 붙이면 실제 첫 커밋의 전체 파일이 된다.

먼저 기록 `stays`, 그 기록의 방 `rooms`, 방에 속한 `check_items`를 만든다. 테이블은 같은 모양의 행(row)을 모아 두는 표이고, `CREATE TABLE app.stays (...)` 괄호 안의 각 줄은 열(column) 이름과 타입, 조건이다. 예를 들어 `id uuid PRIMARY KEY`는 `id` 열에 UUID를 저장하고, 이 값으로 행 하나를 구별하며 중복과 빈 값을 허용하지 않는다는 뜻이다. UUID는 `3b241101-e2bb-4255-8caf-4136c566a962`처럼 겹칠 일이 사실상 없게 만든 36글자 ID이다. ID는 DB가 만들지 않고 뒤의 서비스 코드가 만들어 넣는다. `text`는 길이 제한이 없는 문자열이고, `timestamptz`는 시간대를 반영해 정확한 순간을 저장하는 시각이다. `DEFAULT now()`는 값을 넣지 않으면 행을 만든 순간의 시각을 채운다. `NOT NULL`이 없는 `archived_at`, `deleted_at`은 비어 있을 수 있으며, 비어 있으면 아직 보관·삭제되지 않았다는 뜻이다.

```sql
CREATE SCHEMA IF NOT EXISTS app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;

CREATE TABLE app.stays (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
    city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 80),
    state text NOT NULL CHECK (char_length(state) = 2),
    street text NOT NULL DEFAULT '',
    unit text NOT NULL DEFAULT '',
    zip_code text NOT NULL DEFAULT '',
    time_zone text NOT NULL,
    archived_at timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.rooms (
    id uuid PRIMARY KEY,
    stay_id uuid NOT NULL REFERENCES app.stays(id),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    room_type text NOT NULL CHECK (room_type IN ('living_room','bedroom','kitchen','bathroom','hallway','laundry','other')),
    sort_order integer NOT NULL CHECK (sort_order >= 0),
    UNIQUE (id, stay_id)
);

CREATE TABLE app.check_items (
    id uuid PRIMARY KEY,
    stay_id uuid NOT NULL,
    room_id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    sort_order integer NOT NULL CHECK (sort_order >= 0),
    UNIQUE (id, stay_id),
    FOREIGN KEY (room_id, stay_id) REFERENCES app.rooms(id, stay_id)
);

```

`REFERENCES app.stays(id)`는 방이 존재하는 기록을 가리키게 한다. 이렇게 다른 테이블의 행을 가리키는 열을 외래 키라고 하며, DB는 가리킬 행이 없는 값을 저장하지 않는다. `NOT NULL`은 필수 값, `CHECK`는 값의 범위, `UNIQUE`는 중복 금지 조건이다. 예를 들어 `title`이 빈 문자열인 `stays` 행은 `char_length(title) BETWEEN 1 AND 80` 검사에 걸린다. `check_items`의 `FOREIGN KEY (room_id, stay_id)`는 **방 ID와 기록 ID의 짝**을 함께 확인한다. 방 자체는 존재해도 다른 기록의 방이면 항목을 연결할 수 없다. 이 외래 키가 가리킬 수 있도록 `rooms`에도 `UNIQUE (id, stay_id)`를 둔다. 같은 방식으로 `observations`와 `photos`도 `stay_id`를 함께 들고 다니며, 다른 기록의 점검·항목·관찰에 연결되지 않는다. `stays.state`의 SQL 검사는 두 글자인지만 확인하고, 실제 미국 주 코드 목록은 앞 회차의 입력 스키마가 더 좁게 검사한다. SQL 제약과 입력 스키마가 같은 식을 그대로 복제하지는 않는다.

다음은 입주·퇴거 점검과 관찰, 사진의 메타데이터이다. 같은 파일 아래에 이어 쓴다.

```sql
CREATE TABLE app.inspections (
    id uuid PRIMARY KEY,
    stay_id uuid NOT NULL REFERENCES app.stays(id),
    kind text NOT NULL CHECK (kind IN ('move_in','move_out')),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','completed')),
    inspection_date date,
    edit_version integer NOT NULL DEFAULT 1 CHECK (edit_version > 0),
    baseline_report_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (stay_id, kind),
    UNIQUE (id, stay_id),
    UNIQUE (id, stay_id, kind),
    CHECK ((kind = 'move_in' AND baseline_report_id IS NULL) OR (kind = 'move_out' AND baseline_report_id IS NOT NULL))
);

CREATE TABLE app.observations (
    id uuid PRIMARY KEY,
    stay_id uuid NOT NULL,
    inspection_id uuid NOT NULL,
    item_id uuid NOT NULL,
    condition text CHECK (condition IN ('no_issue','issue','not_applicable','not_checked')),
    notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (inspection_id, item_id),
    UNIQUE (id, stay_id),
    FOREIGN KEY (inspection_id, stay_id) REFERENCES app.inspections(id, stay_id),
    FOREIGN KEY (item_id, stay_id) REFERENCES app.check_items(id, stay_id)
);

CREATE TABLE app.photos (
    id uuid PRIMARY KEY,
    stay_id uuid NOT NULL,
    observation_id uuid NOT NULL,
    client_upload_id uuid NOT NULL,
    source_sha256 text NOT NULL CHECK (char_length(source_sha256) = 64),
    storage_key text NOT NULL UNIQUE,
    preview_key text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','failed')),
    stored_mime text NOT NULL DEFAULT 'image/webp',
    byte_size integer,
    width integer,
    height integer,
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    removed_at timestamptz,
    last_error text,
    UNIQUE (stay_id, client_upload_id),
    UNIQUE (id, stay_id),
    FOREIGN KEY (observation_id, stay_id) REFERENCES app.observations(id, stay_id)
);

```

`inspections`의 `UNIQUE (stay_id, kind)`는 한 기록에서 입주·퇴거 점검을 각 하나씩만 두게 한다. `CHECK`는 입주 점검에 기준 보고서가 없어야 하고, 퇴거 점검에는 기준 보고서가 있어야 한다고 정한다. `inspection_date date`는 달력 날짜이고, `created_at timestamptz`는 발생 시각이다. `observations`의 `condition`은 `NULL`일 수 있다. SQL의 `CHECK (condition IN ('no_issue','issue','not_applicable','not_checked'))`는 값이 `NULL`이면 참·거짓을 정하지 못해 통과시키므로, `NOT NULL`처럼 빈 값을 막지 않는다. 아직 상태를 고르지 않은 초안도 저장해야 하므로 이 열에는 `NOT NULL`을 붙이지 않는다. 메모가 필요한 조건인지는 앞 회차의 스키마가 검사하고, 완료할 수 있는지는 뒤의 서비스가 다시 확인한다.

사진은 처음에 `pending` 행으로 예약되고 이후 `ready` 또는 `failed`가 된다. `UNIQUE (stay_id, client_upload_id)`는 한 기록 안에서 같은 업로드 ID로 행이 두 개 생기지 않게 해, 다시 보낸 업로드를 같은 요청으로 알아볼 수 있게 한다. 이미지 바이트를 검증·변환·저장하는 코드는 07회차에서 작성한다. 지금은 사진 파일을 DB에 넣지 않고 위치와 상태를 기록할 열만 만든다.

## 완료본과 공유 링크는 별도 행으로 둔다

세 번째 SQL 블록을 같은 파일 끝에 이어 쓴다.

```sql
CREATE TABLE app.reports (
    id uuid PRIMARY KEY,
    stay_id uuid NOT NULL,
    inspection_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('move_in','move_out')),
    report_version integer NOT NULL CHECK (report_version > 0),
    source_edit_version integer NOT NULL CHECK (source_edit_version > 0),
    request_id uuid NOT NULL,
    snapshot jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (inspection_id, report_version),
    UNIQUE (inspection_id, request_id),
    UNIQUE (id, stay_id),
    FOREIGN KEY (inspection_id, stay_id, kind) REFERENCES app.inspections(id, stay_id, kind)
);

ALTER TABLE app.inspections ADD CONSTRAINT inspection_baseline_fk
    FOREIGN KEY (baseline_report_id, stay_id) REFERENCES app.reports(id, stay_id);

CREATE TABLE app.report_photos (
    stay_id uuid NOT NULL,
    report_id uuid NOT NULL,
    photo_id uuid NOT NULL,
    PRIMARY KEY (report_id, photo_id),
    FOREIGN KEY (report_id, stay_id) REFERENCES app.reports(id, stay_id),
    FOREIGN KEY (photo_id, stay_id) REFERENCES app.photos(id, stay_id)
);

CREATE TABLE app.share_links (
    id uuid PRIMARY KEY,
    stay_id uuid NOT NULL,
    report_id uuid NOT NULL,
    token_hash text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (expires_at > created_at),
    FOREIGN KEY (report_id, stay_id) REFERENCES app.reports(id, stay_id)
);

CREATE INDEX stays_owner_updated_idx ON app.stays(owner_id, archived_at, updated_at DESC);
CREATE INDEX rooms_stay_order_idx ON app.rooms(stay_id, sort_order);
CREATE INDEX items_room_order_idx ON app.check_items(room_id, sort_order);
CREATE INDEX observations_inspection_idx ON app.observations(inspection_id);
CREATE INDEX photos_observation_current_idx ON app.photos(observation_id, removed_at, status);
CREATE INDEX reports_inspection_version_idx ON app.reports(inspection_id, report_version DESC);
CREATE INDEX report_photos_photo_idx ON app.report_photos(photo_id);
CREATE INDEX shares_report_idx ON app.share_links(report_id, created_at DESC);
CREATE UNIQUE INDEX shares_one_unrevoked_idx ON app.share_links(report_id) WHERE revoked_at IS NULL;

CREATE FUNCTION app.reject_report_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Completed reports cannot be updated';
END;
$$;
CREATE TRIGGER report_immutable BEFORE UPDATE ON app.reports
    FOR EACH ROW EXECUTE FUNCTION app.reject_report_update();

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON SCHEMA app FROM anon;
        REVOKE ALL ON ALL TABLES IN SCHEMA app FROM anon;
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON SCHEMA app FROM authenticated;
        REVOKE ALL ON ALL TABLES IN SCHEMA app FROM authenticated;
    END IF;
END;
$$;
```

`reports.snapshot`은 완료 순간의 내용을 담는 `jsonb`이다. `jsonb`는 JSON 값을 PostgreSQL이 읽기 좋은 이진 형식으로 저장하는 열 타입이며, 02회차의 `ReportSnapshot` 객체를 한 칸에 통째로 담는다. `FOREIGN KEY (inspection_id, stay_id, kind)`는 보고서의 종류가 그 점검의 종류와 같아야 한다는 조건까지 함께 검사한다. `UNIQUE (inspection_id, report_version)`은 한 점검에 같은 보고서 번호가 두 번 생기지 않게 하고, `UNIQUE (inspection_id, request_id)`는 같은 완료 요청을 다시 보냈을 때 보고서가 두 번 생기지 않게 하는 기반이다. 트리거는 테이블에 특정 변경이 일어날 때 DB가 자동으로 실행하는 함수이다. SQL의 `report_immutable` 트리거는 `BEFORE UPDATE ON app.reports`로 등록되어, 보고서 행을 고치려 하면 바꾸기 전에 `app.reject_report_update()`를 실행하고 그 안의 `RAISE EXCEPTION`으로 오류를 낸다. 즉 **기존 완료 보고서 행의 UPDATE를 거부**한다. 그래서 뒤에서 내용을 고쳐 새 보고서를 만들 때는 옛 행을 고치지 않고 새 버전 행을 넣는다.

`inspections.baseline_report_id`는 `reports`를 가리키고 `reports.inspection_id`는 다시 `inspections`를 가리킨다. 그래서 두 테이블을 만든 뒤 `ALTER TABLE`로 기준 보고서 외래 키 `inspection_baseline_fk`를 추가한다. 이 키도 `(baseline_report_id, stay_id)` 짝을 검사하므로 기준 보고서는 같은 기록의 보고서여야 한다. `report_photos`는 완료본이 참조하는 사진을 별도로 묶는다. 공유 링크의 `token_hash`는 원본 토큰 대신 조회용 해시(원래 값으로 되돌릴 수 없게 계산한 요약값)를 저장할 열이며, `expires_at`과 `revoked_at`은 링크 사용 가능 범위를 정한다. `CREATE INDEX`로 만드는 인덱스는 DB가 테이블 전체를 훑지 않고도 특정 열 값으로 행을 빨리 찾도록 따로 정리해 두는 목록이다. 예를 들어 `stays_owner_updated_idx`는 사용자별 기록을 최근 수정 순으로 읽는 목록 조회를 빠르게 한다. `CREATE UNIQUE INDEX`는 여기에 중복 금지 조건을 더한다. 부분 고유 인덱스 `shares_one_unrevoked_idx`는 `WHERE revoked_at IS NULL`인 행만 대상으로 하므로, 보고서당 취소되지 않은 링크를 하나만 허용한다.

PostgreSQL은 접속하는 계정 단위인 역할(role)마다 권한을 준다. `PUBLIC`은 모든 역할을 뜻하므로, 파일 첫 부분의 `REVOKE ALL ON SCHEMA app FROM PUBLIC`은 별도로 허용받지 않은 역할이 `app` 스키마에 접근하지 못하게 한다. 마지막 `DO $$ ... $$` 블록은 Supabase의 `anon`·`authenticated` 역할이 있을 때만 그 역할의 스키마·테이블 권한을 거둔다. `IF EXISTS`로 역할을 먼저 확인하므로 그런 역할이 없는 로컬 PGlite에서도 같은 SQL이 실패하지 않는다. 브라우저는 테이블에 직접 접속하지 않고 API를 거친다. 계약의 입력 검사는 사용자에게 보여 줄 오류를 만들고, DB 제약은 어떤 경로로 들어온 행이든 관계가 맞는지 마지막에 검사한다. 하는 일이 다르므로 두 검사를 함께 둔다.

첫 커밋의 변경 파일은 SQL 한 개이다.

| 기준 커밋                                | 추가                            | 수정 | 삭제 |
| ---------------------------------------- | ------------------------------- | ---- | ---- |
| `feat(db): add the rental record schema` | `db/migrations/001_initial.sql` | 없음 | 없음 |

이 시점에는 `scripts/migrate.ts`가 없어 SQL을 실행할 수 없다. 테이블 생성 순서, `(room_id, stay_id)` 외래 키, 보고서 트리거를 파일에서 확인한 뒤 프로젝트 루트에서 첫 커밋을 만든다.

```sh
git add db/migrations/001_initial.sql
git diff --cached --check
git commit -m "feat(db): add the rental record schema"
```

## 실행 모드를 먼저 읽고 DB 어댑터를 만든다

두 번째 커밋은 프로젝트 루트에서 `mkdir -p apps/api/src scripts`를 실행하는 것으로 시작한다. 먼저 `apps/api/src/config.ts`를 작성한다. DB 어댑터는 이 파일이 정한 로컬·호스팅 모드와 저장 위치를 받아야 만들 수 있다. 아래는 **전체 파일**이다.

```ts
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

export interface AppConfig {
  mode: 'demo' | 'supabase';
  port: number;
  host: string;
  appUrl: string;
  dataDir: string;
  databaseUrl?: string;
  databaseSsl: boolean;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseServiceKey?: string;
  storageBucket: string;
  isProduction: boolean;
  isTest: boolean;
  demoSecret: string;
}

export function readConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const mode = process.env.APP_MODE || 'demo';
  if (mode !== 'demo' && mode !== 'supabase') throw new Error('APP_MODE must be demo or supabase.');
  const config: AppConfig = {
    mode,
    port: Number(process.env.PORT || 3001),
    host: mode === 'demo' ? '127.0.0.1' : '0.0.0.0',
    appUrl: process.env.APP_URL || 'http://127.0.0.1:5173',
    dataDir: path.resolve(process.env.DATA_DIR || '.data'),
    databaseUrl: process.env.DATABASE_URL || undefined,
    databaseSsl: process.env.DATABASE_SSL !== 'false',
    supabaseUrl: process.env.SUPABASE_URL || undefined,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || undefined,
    supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || undefined,
    storageBucket: process.env.SUPABASE_STORAGE_BUCKET || 'condition-photos',
    isProduction: process.env.NODE_ENV === 'production',
    isTest: process.env.NODE_ENV === 'test',
    demoSecret: randomBytes(48).toString('base64url'),
    ...overrides,
  };
  if (
    !Number.isInteger(config.port) ||
    config.port < (config.isTest ? 0 : 1) ||
    config.port > 65535
  )
    throw new Error('PORT must be between 1 and 65535.');
  const origin = new URL(config.appUrl);
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.origin !== config.appUrl.replace(/\/$/, '')
  )
    throw new Error('APP_URL must be an HTTP origin without a path.');
  config.appUrl = origin.origin;
  config.dataDir = path.resolve(config.dataDir);
  if (config.mode === 'demo') {
    if (config.isProduction)
      throw new Error('Demo mode is local only. Set APP_MODE=supabase for production.');
    if (!['127.0.0.1', 'localhost', '::1'].includes(config.host))
      throw new Error('Demo mode must bind to loopback.');
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname))
      throw new Error('Demo APP_URL must use localhost or a loopback address.');
  } else {
    for (const key of [
      'databaseUrl',
      'supabaseUrl',
      'supabaseAnonKey',
      'supabaseServiceKey',
    ] as const) {
      if (!config[key]) throw new Error(`Missing configuration: ${key}`);
    }
    const supabase = new URL(config.supabaseUrl!);
    if (supabase.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(supabase.hostname))
      throw new Error('SUPABASE_URL must use HTTPS.');
    if (config.isProduction && origin.protocol !== 'https:')
      throw new Error('Production APP_URL must use HTTPS.');
  }
  return config;
}
```

환경 변수는 코드 밖에서 실행 설정을 넘기는 `이름=값` 쌍이다. 아래 확인 단계의 `APP_MODE=invalid npm run db:migrate`처럼 명령 앞에 적거나 프로젝트 루트의 `.env` 파일에 적으면, Node.js 코드에서 `process.env.APP_MODE`로 읽힌다. 파일 맨 위의 `dotenv.config({ quiet: true })`가 `.env` 파일을 읽어 `process.env`에 넣는다. `readConfig`는 이 환경 변수에서 값을 읽고, 별도 `overrides`가 있으면 마지막에 덮어쓴다. 덮어쓴 값도 그 뒤의 검사를 똑같이 거치므로, 아래 테스트처럼 `host: '0.0.0.0'`을 넘겨 거부되는지 확인할 수 있다. `Partial<AppConfig>`는 `AppConfig`의 모든 필드를 선택 사항으로 만든 타입이라, 테스트에서 일부 설정만 바꿔 넘길 수 있다. 기본 `APP_MODE`는 `demo`이고, `DATA_DIR`이 없으면 명령을 실행한 폴더의 `.data`를 쓴다. 프로젝트 루트에서 실행하면 루트의 `.data`이다. `APP_MODE=invalid`이면 `readConfig` 첫 부분에서 오류가 나므로 `createDatabase`는 호출되지 않는다. 모드와 관계없이 `PORT`는 1~65535의 정수여야 하고(테스트에서는 0도 허용), `APP_URL`은 경로가 없는 `http:`·`https:` 주소여야 한다. 데모 모드의 `host`는 `127.0.0.1`로 정해지고, `NODE_ENV=production`이거나 `APP_URL`이 로컬 주소가 아니면 오류를 낸다. Supabase 모드는 `DATABASE_URL`, `SUPABASE_URL`, 두 Supabase 키를 모두 요구하고, 빠진 값이 있으면 `Missing configuration: ...` 오류를 낸다. 또 `SUPABASE_URL`은 로컬 주소가 아니면 HTTPS여야 하고, 프로덕션에서는 `APP_URL`도 HTTPS여야 한다. 설정을 먼저 검사하므로 잘못된 모드로 파일을 만들거나 DB에 연결하는 일이 생기지 않는다.

`process.env.APP_MODE || 'demo'`의 `||`는 왼쪽 값이 비어 있으면(`undefined`나 빈 문자열) 오른쪽 기본값을 쓴다. 환경 변수는 늘 문자열이므로 `Number(process.env.PORT || 3001)`이 `'8080'`을 숫자 8080으로 바꾼다. 숫자가 아닌 `'abc'`는 숫자가 아님을 뜻하는 `NaN`이 되어 `Number.isInteger` 검사에 걸린다. `mode === 'demo' ? '127.0.0.1' : '0.0.0.0'`은 02회차에서 본 삼항 연산자이다. `throw new Error('...')`는 오류 객체를 만들어 던지며, 받아 주는 `try/catch`가 없으면 그 자리에서 함수와 명령이 함께 멈춘다. `new URL(config.appUrl)`은 주소를 `protocol`(`http:`), `hostname`(`127.0.0.1`), `origin`(`http://127.0.0.1:5173`) 같은 부분으로 나눈 객체이다. `['http:', 'https:'].includes(origin.protocol)`은 배열에 그 값이 들어 있는지 확인하고, `config.appUrl.replace(/\/$/, '')`은 주소 끝의 `/` 하나를 지운 문자열을 만든다. Supabase 모드의 `for (const key of [...])`는 배열의 원소를 하나씩 꺼내 반복하며, 필요한 설정 이름마다 값이 있는지 확인한다. 그 뒤 `new URL(config.supabaseUrl!)`의 `!`는 값이 `undefined`가 아니라고 TypeScript에 알리는 표시이며, 바로 앞의 반복에서 값을 확인했기 때문에 붙일 수 있다. `randomBytes(48).toString('base64url')`은 Node.js `crypto` 모듈로 추측할 수 없는 48바이트 난수를 만들어 글자로 바꾼다. base64url은 바이트를 영문자·숫자와 `-`, `_`만으로 적는 방식이다.

다음 세 블록은 **같은 `apps/api/src/db.ts`의 연속된 부분**이고, 차례로 붙이면 전체 파일이 된다. 먼저 두 DB 구현이 공유할 계약을 선언한다.

```ts
import fs from 'node:fs/promises';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import type { AppConfig } from './config.js';

export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}
export interface SqlClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}
export interface Database extends SqlClient {
  transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

pg.types.setTypeParser(1082, (value) => value);

```

`import pg from 'pg'`와 달리 `import type { AppConfig }`는 타입만 가져오며, 실행할 JavaScript에는 남지 않는다. DB 작업은 네트워크나 파일을 거치므로 결과가 바로 나오지 않는다. 그래서 `query`는 결과 대신 `Promise<QueryResult<T>>`를 돌려준다. Promise는 나중에 도착할 결과를 담는 객체이고, `async`로 선언한 함수 안에서 `await`를 붙이면 결과가 올 때까지 기다렸다가 값을 꺼낸다. `Promise<void>`는 돌려줄 값 없이 끝났다는 사실만 알리는 Promise이다. `SqlClient.query<T>`의 `T`는 조회 결과 행의 TypeScript 타입을 표시할 뿐, 실행 중에 DB 응답을 검사하지는 않는다. `Database`는 조회·실행에 더해 `transaction`과 `close`를 제공한다. 값을 넘기고 결과 행을 받는 `query`와 달리, `exec`은 마이그레이션 파일처럼 결과 행이 필요 없는 SQL 문장 여러 개를 한 번에 실행한다. 트랜잭션은 여러 SQL 작업을 하나로 묶어 모두 반영하거나 모두 취소하는 단위이다. 예를 들어 기록 행과 방 행을 함께 넣다가 방에서 오류가 나면 기록 행도 남지 않는다. `transaction<T>(fn: (tx: SqlClient) => Promise<T>)`는 여러 SQL 작업을 같은 트랜잭션 안에서 실행하고 결과 `T`를 돌려줄 콜백 형태이다. 콜백은 다른 함수에 인자로 넘겨 그 함수가 나중에 부르게 하는 함수이며, 여기서는 `fn`이 콜백이다. `pg.types.setTypeParser(1082, ...)`의 `1082`는 PostgreSQL의 `date` 타입 식별자이다. 이 설정은 점검 날짜처럼 시간대가 없는 값을 JavaScript 시각으로 바꾸지 않고 문자열로 남긴다. 다음 블록의 PGlite도 `parsers: { 1082: ... }`로 같은 규칙을 쓴다.

다음 부분은 같은 `Database` 인터페이스를 PostgreSQL과 로컬 PGlite로 각각 구현한다.

```ts
export async function createDatabase(config: AppConfig): Promise<Database> {
  if (config.databaseUrl) {
    const pool = new pg.Pool({
      connectionString: config.databaseUrl,
      ssl: config.databaseSsl ? { rejectUnauthorized: true } : false,
      max: config.isTest ? 8 : 10,
    });
    return {
      async exec(sql: string) {
        await pool.query(sql);
      },
      async query<T>(sql: string, params: unknown[] = []) {
        const result = await pool.query(sql, params);
        return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
      },
      async transaction<T>(fn: (tx: SqlClient) => Promise<T>) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const value = await fn({
            async exec(sql: string) {
              await client.query(sql);
            },
            async query<R>(sql: string, params: unknown[] = []) {
              const result = await client.query(sql, params);
              return { rows: result.rows as R[], rowCount: result.rowCount ?? 0 };
            },
          });
          await client.query('COMMIT');
          return value;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      },
      async close() {
        await pool.end();
      },
    };
  }
  if (config.mode !== 'demo') throw new Error('PostgreSQL is required in Supabase mode.');
  await fs.mkdir(config.dataDir, { recursive: true });
  const database = await PGlite.create(path.join(config.dataDir, 'db'), {
    parsers: { 1082: (value: string) => value },
  });
  return {
    async exec(sql: string) {
      await database.exec(sql);
    },
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await database.query<T>(sql, params);
      return { rows: result.rows, rowCount: result.affectedRows || result.rows.length };
    },
    async transaction<T>(fn: (tx: SqlClient) => Promise<T>) {
      return database.transaction(async (transaction) =>
        fn({
          async exec(sql: string) {
            await transaction.exec(sql);
          },
          async query<R>(sql: string, params: unknown[] = []) {
            const result = await transaction.query<R>(sql, params);
            return { rows: result.rows, rowCount: result.affectedRows || result.rows.length };
          },
        }),
      );
    },
    async close() {
      await database.close();
    },
  };
}

```

`DATABASE_URL`이 있으면 `pg.Pool`을 사용한다. 풀(pool)은 DB 연결 여러 개를 열어 두고 요청마다 하나씩 빌려 쓰게 하는 객체이다. 트랜잭션에서는 연결 하나를 빌려 `BEGIN`을 실행하고, 콜백이 성공하면 `COMMIT`, 오류가 나면 `ROLLBACK`한 뒤 연결을 반납한다. `finally`는 성공·실패 어느 쪽에서도 `client.release()`를 호출한다. `result.rows as T[]`의 `as`는 값의 타입을 TypeScript에 알려 주는 타입 단언이며 실행 중에 검사하지 않는다. `result.rowCount ?? 0`의 `??`는 왼쪽 값이 `null`이나 `undefined`일 때만 오른쪽 값을 쓴다. `0 || 5`는 5이지만 `0 ?? 5`는 0이므로, 0도 올바른 값인 행 수에는 `??`를 쓴다. DB URL이 없으면 데모 모드에서만 `.data/db` 아래에 PGlite를 열고, Supabase 모드에서는 `PostgreSQL is required in Supabase mode.` 오류를 낸다. `path.join(config.dataDir, 'db')`는 운영체제에 맞는 구분자로 경로 조각을 이어 붙인다. PGlite 쪽은 `database.transaction`이 `BEGIN`·`COMMIT`·`ROLLBACK`을 대신 처리한다. 두 구현이 `query`, `exec`, `transaction`, `close`를 같은 이름으로 제공하므로 뒤의 서비스는 저장 방식마다 코드를 따로 작성하지 않는다.

마지막 부분은 적용한 SQL 파일 이름을 기록해 같은 파일을 다시 실행하지 않게 한다.

```ts
export async function migrate(db: Database): Promise<void> {
  await db.exec(
    'CREATE SCHEMA IF NOT EXISTS app; REVOKE ALL ON SCHEMA app FROM PUBLIC; CREATE TABLE IF NOT EXISTS app.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const directory = path.resolve('db/migrations');
  const files = (await fs.readdir(directory)).filter((name) => /^\d+.*\.sql$/.test(name)).sort();
  for (const name of files) {
    await db.transaction(async (tx) => {
      // The same lock is used by both startup and the explicit migration command.
      await tx.query('LOCK TABLE app.schema_migrations IN EXCLUSIVE MODE');
      const existing = await tx.query('SELECT name FROM app.schema_migrations WHERE name = $1', [
        name,
      ]);
      if (existing.rowCount) return;
      const sql = await fs.readFile(path.join(directory, name), 'utf8');
      await tx.exec(sql);
      await tx.query('INSERT INTO app.schema_migrations (name) VALUES ($1)', [name]);
    });
  }
}
```

`migrate`는 먼저 `app.schema_migrations` 표를 준비하고, 정규식 `/^\d+.*\.sql$/`에 맞는 파일, 즉 이름이 숫자로 시작하는 `.sql` 파일을 정렬해 읽는다. `fs.readdir(directory)`는 폴더 안 파일 이름의 배열을 돌려준다. `.filter(조건 함수)`는 조건 함수가 참을 돌려준 원소만 남긴 새 배열을, `.sort()`는 문자열 순서로 정렬한 배열을 만든다. 예를 들어 `['002_b.sql', '001_a.sql', 'notes.txt']`는 `['001_a.sql', '002_b.sql']`이 된다. `for (const name of files)`는 파일 이름마다 반복하고, `fs.readFile(..., 'utf8')`은 파일 내용을 문자열로 읽는다. `path.resolve('db/migrations')`는 명령을 실행한 폴더를 기준으로 경로를 만들므로, 마이그레이션은 프로젝트 루트에서 실행해야 한다. 각 파일마다 트랜잭션 안에서 `LOCK TABLE ... IN EXCLUSIVE MODE`로 이력 표를 잠그고, 파일 이름이 이미 기록됐다면 건너뛴다. 코드 주석대로 09회차의 서버 시작 과정도 같은 `migrate`를 부르므로, 서버와 마이그레이션 명령이 겹쳐 실행돼도 잠금 때문에 한쪽씩 차례로 적용한다. 처음 실행하면 SQL 적용과 파일 이름 기록을 한 트랜잭션에서 함께 저장한다. 실패하면 둘 다 되돌아가므로 중간까지만 적용된 마이그레이션이 남지 않는다. 같은 명령을 두 번 실행해도 테이블을 중복 생성하지 않는 것도 이 기록 덕분이다.

프로젝트 루트에서 `scripts/migrate.ts` **전체 파일**을 작성한다. 실행 흐름은 이 파일 → `readConfig()` → `createDatabase()` → `migrate()` → `close()`이다.

```ts
import { readConfig } from '../apps/api/src/config.js';
import { createDatabase, migrate } from '../apps/api/src/db.js';

const db = await createDatabase(readConfig());
try {
  await migrate(db);
  console.log('Database migrations applied.');
} finally {
  await db.close();
}
```

`const db = await createDatabase(readConfig())`처럼 함수 밖에서 바로 쓰는 `await`는 ES 모듈 파일에서 쓸 수 있는 최상위 `await`이다. `try/finally`는 마이그레이션이 실패해도 DB 연결을 닫는다. 성공하면 `Database migrations applied.`가 출력된다. 두 번째 실행도 같은 문구를 출력하지만, 이미 기록된 SQL은 다시 적용하지 않는다.

## 사진 저장 어댑터는 여기서 인터페이스만 준비한다

같은 커밋에 `apps/api/src/storage.ts`도 추가한다. 아래는 **전체 파일**이다. 마이그레이션 명령은 이 파일을 import하지 않는다.

```ts
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { AppConfig } from './config.js';

export interface StoredFile {
  key: string;
  createdAt: string;
}
export interface PhotoStorage {
  validate?(): Promise<void>;
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(keys: string[]): Promise<void>;
  list(): Promise<StoredFile[]>;
}

function checkKey(key: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9/_-]{0,255}\.webp$/.test(key))
    throw new Error('Invalid photo storage key.');
}

export function createStorage(config: AppConfig): PhotoStorage {
  if (config.mode === 'supabase') {
    const client = createClient(config.supabaseUrl!, config.supabaseServiceKey!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const bucket = client.storage.from(config.storageBucket);
    return {
      async validate() {
        const { data, error } = await client.storage.getBucket(config.storageBucket);
        if (error || !data)
          throw new Error('The configured photo bucket is not available.', { cause: error });
        if (data.public)
          throw new Error(
            'The photo bucket must be private. Public storage would bypass report access rules.',
          );
      },
      async put(key, bytes) {
        checkKey(key);
        const { error } = await bucket.upload(key, bytes, {
          contentType: 'image/webp',
          upsert: false,
          cacheControl: '0',
        });
        if (error) throw new Error('Photo storage write failed.', { cause: error });
      },
      async get(key) {
        checkKey(key);
        const { data, error } = await bucket.download(key);
        if (error || !data) throw new Error('Photo storage read failed.', { cause: error });
        return Buffer.from(await data.arrayBuffer());
      },
      async remove(keys) {
        keys.forEach(checkKey);
        for (let offset = 0; offset < keys.length; offset += 100) {
          const { error } = await bucket.remove(keys.slice(offset, offset + 100));
          if (error) throw new Error('Photo storage cleanup failed.', { cause: error });
        }
      },
      async list() {
        const files: StoredFile[] = [];
        async function walk(prefix: string) {
          for (let offset = 0; ; offset += 1000) {
            const { data, error } = await bucket.list(prefix, {
              limit: 1000,
              offset,
              sortBy: { column: 'name', order: 'asc' },
            });
            if (error) throw new Error('Photo storage listing failed.', { cause: error });
            for (const entry of data || []) {
              const key = prefix ? `${prefix}/${entry.name}` : entry.name;
              if (!entry.id) await walk(key);
              else files.push({ key, createdAt: entry.created_at || new Date().toISOString() });
            }
            if (!data || data.length < 1000) break;
          }
        }
        await walk('');
        return files;
      },
    };
  }

  const directory = path.join(config.dataDir, 'photos');
  const filePath = (key: string) => {
    checkKey(key);
    return path.join(directory, key);
  };
  return {
    async put(key, bytes) {
      const file = filePath(key);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
    },
    async get(key) {
      return fs.readFile(filePath(key));
    },
    async remove(keys) {
      for (const key of keys) await fs.rm(filePath(key), { force: true });
    },
    async list() {
      const files: StoredFile[] = [];
      async function walk(relative: string) {
        const folder = path.join(directory, relative);
        let entries;
        try {
          entries = await fs.readdir(folder, { withFileTypes: true });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
          throw error;
        }
        for (const entry of entries) {
          const key = [relative, entry.name].filter(Boolean).join('/');
          if (entry.isDirectory()) await walk(key);
          else if (entry.isFile() && entry.name.endsWith('.webp')) {
            const stat = await fs.stat(path.join(directory, key));
            files.push({ key, createdAt: stat.birthtime.toISOString() });
          }
        }
      }
      await walk('');
      return files;
    },
  };
}
```

`PhotoStorage`는 `put`, `get`, `remove`, `list`라는 공통 작업을 정의한다. `createStorage`는 Supabase 모드에서는 버킷이 비공개인지 확인하는 `validate`가 있는 저장소를, 데모 모드에서는 `.data/photos`를 쓰는 저장소를 돌려준다. Supabase 쪽은 `createClient`로 Supabase 클라이언트를 만들고, `client.storage.from(config.storageBucket)`으로 고른 버킷에 `upload`·`download`·`remove`·`list`를 부른다. 버킷은 Supabase Storage에서 파일을 모아 두는 최상위 저장 공간이다. 이 클라이언트는 데이터 접근 규칙을 건너뛰는 관리자용 `SUPABASE_SERVICE_ROLE_KEY`로 접속하므로 서버에서만 쓴다. 공개 버킷이면 파일 주소만 알아도 누구나 받을 수 있어 보고서 접근 규칙을 거치지 않으므로, `validate`는 공개 버킷을 거부한다. 데모 저장소는 Node.js의 파일 모듈 `fs/promises`로 그 폴더에 파일을 쓰고 읽는다. `writeFile`의 `flag: 'wx'`는 같은 이름의 파일이 이미 있으면 덮어쓰지 않고 실패하게 하고, `mode: 0o600`은 macOS·Linux에서 파일 소유자만 읽고 쓸 수 있게 한다.

코드의 `Buffer`는 Node.js가 파일 내용 같은 바이트 묶음을 담는 객체이다. 사진은 글자가 아니라 바이트이므로 `put`·`get`은 문자열 대신 `Buffer`를 주고받는다. `validate?()`의 `?`는 이 메서드가 없는 저장소도 있다는 뜻이다. `const { data, error } = await ...`는 결과 객체에서 `data`와 `error` 속성을 같은 이름의 변수로 꺼내는 구조 분해 문법이다. Supabase 함수는 실패해도 오류를 던지지 않고 `error`에 담아 돌려주므로, 코드가 `error`를 확인해 직접 `throw`한다. `{ cause: error }`는 원래 오류를 새 오류에 붙여 둔다. `createClient(config.supabaseUrl!, ...)`의 `!`도 `readConfig`가 이미 확인한 값이라는 표시이다. `remove`는 `keys.forEach(checkKey)`로 배열의 키마다 `checkKey`를 부르고, `keys.slice(offset, offset + 100)`으로 100개씩 잘라 지운다. `list`는 찾은 파일을 `files.push(...)`로 배열 끝에 하나씩 더한다.

`checkKey`의 정규식은 영문자·숫자로 시작하고, 그 뒤에는 영문자·숫자와 `/`, `_`, `-`만 올 수 있는 `.webp` 키만 받는다. 그래서 `../x.webp`처럼 `.`이 경로에 들어간 키로 저장 폴더 밖을 가리킬 수 없다. 이 회차의 `npm run db:migrate`는 **사진 저장 어댑터를 만들거나 호출하지 않는다**. 업로드·변환·삭제 흐름은 07회차에서 다룬다.

`tests/contracts.test.ts`에는 기존 02회차 테스트를 유지하고 아래 import 한 줄을 기존 import들 **바로 뒤에 추가**한다.

```ts
import { readConfig } from '../apps/api/src/config.js';
```

같은 파일 맨 아래에 다음 블록을 **그대로 덧붙인다**.

```ts
describe('runtime boundaries', () => {
  it('refuses production demo mode', () => {
    expect(() => readConfig({ mode: 'demo', isProduction: true })).toThrow(/Demo mode/);
  });

  it('refuses to expose demo mode through a public bind address', () => {
    expect(() => readConfig({ mode: 'demo', isProduction: false, host: '0.0.0.0' })).toThrow(
      /loopback/,
    );
  });

  it('refuses a non-local application origin in demo mode', () => {
    expect(() =>
      readConfig({
        mode: 'demo',
        isProduction: false,
        host: '127.0.0.1',
        appUrl: 'https://example.com',
      }),
    ).toThrow(/localhost|loopback/);
  });
});
```

세 사례는 `readConfig`가 프로덕션 데모 모드, 외부 바인딩 주소, 외부 앱 주소를 거부하는지 확인한다. `toThrow(/Demo mode/)`처럼 정규식을 넘기면 던진 오류의 메시지에 그 문구가 들어 있는지 검사한다. 세 정규식은 각각 `readConfig`의 `Demo mode is local only...`, `Demo mode must bind to loopback.`, `Demo APP_URL must use localhost or a loopback address.` 메시지와 맞는다. 설정 검사만 다루므로 실제 Supabase 연결이나 사진 저장은 이 테스트로 확인되지 않는다.

## 마이그레이션을 두 번 실행해 확인한다

Node.js 24에서 앞 회차의 의존성 설치를 마친 뒤, 프로젝트 루트에서 **기본 데모 모드**로 실행한다. 아래의 `.data/db` 결과는 새 연습 폴더에 `.env`가 없고 `APP_MODE`, `DATABASE_URL`, `DATA_DIR`, `APP_URL`, `NODE_ENV`가 셸에 설정되지 않은 경우를 전제로 한다. 외부 PostgreSQL이나 Supabase 계정은 필요 없다.

```sh
node --version
npm run db:migrate
npm run db:migrate
npx vitest run tests/contracts.test.ts
npm run typecheck
```

두 마이그레이션 명령의 예상 결과는 모두 `Database migrations applied.`와 종료 코드 0이다. 첫 실행은 `.data/db`에 로컬 DB를 만들고 `001_initial.sql`을 적용한다. 두 번째 실행은 이력 표를 보고 같은 파일을 건너뛴다. `.data`는 `.gitignore` 대상이므로 커밋하지 않는다. 계약 테스트의 예상 결과는 **1개 파일·12개 사례 통과**이고, 타입 검사는 종료 코드 0이다. `npm run typecheck`는 이 커밋 시점에 있는 API 설정·어댑터, 웹 설정, 계약 테스트를 검사한다. 이 명령들은 호스팅 PostgreSQL이나 실제 Supabase 저장소의 연결을 확인하지 않는다.

설정 실패도 같은 루트에서 확인할 수 있다. macOS/zsh에서는 다음 명령을 실행한다.

```sh
APP_MODE=invalid npm run db:migrate
```

예상 결과는 `APP_MODE must be demo or supabase.` 오류와 0이 아닌 종료 코드이다. `readConfig`가 DB를 열기 전에 멈추기 때문이다. 이 회차에는 업로드를 호출하는 서비스가 없으므로 `.data/photos`는 확인하지 않는다.

두 번째 커밋의 변경 파일은 다음과 같다.

| 기준 커밋                                                | 추가                                                                                            | 수정                      | 삭제 |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------- | ---- |
| `feat(runtime): add database and photo storage adapters` | `apps/api/src/config.ts`, `apps/api/src/db.ts`, `apps/api/src/storage.ts`, `scripts/migrate.ts` | `tests/contracts.test.ts` | 없음 |

위 검증을 마친 뒤 프로젝트 루트에서 두 번째 커밋을 만든다.

```sh
git add apps/api/src/config.ts apps/api/src/db.ts apps/api/src/storage.ts scripts/migrate.ts tests/contracts.test.ts
git diff --cached --check
git commit -m "feat(runtime): add database and photo storage adapters"
```

푸시는 아직 하지 않는다. 다음 회차에서는 이 DB·설정 경계 위에 입력 오류 처리와 DB 행 변환을 올린다.
