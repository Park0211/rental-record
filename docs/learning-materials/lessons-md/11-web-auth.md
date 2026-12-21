# 11. 로그인 동작을 첫 화면에 연결하기

기준 커밋: `feat(web): add the public and authentication shell`

API에는 데모 로그인과 `/api/me`가 있지만 사용자가 누를 버튼은 아직 없다. 이 회차에서는 **로그인 버튼을 누르면 어떤 요청이 나가고 화면 상태가 어떻게 바뀌는지**를 코드로 잇는다. 사용자가 **Sign in**을 누르면 `AuthPage`의 `onSubmit` → `AuthProvider`의 `signIn` → `api/client.ts`의 데모 로그인 요청 → 토큰 저장과 `user` 상태 갱신 → `/stays` 이동 순서로 이어진다. 이 흐름에 필요한 공통 구성 요소, API 클라이언트, 인증 상태, 로그인 화면, 라우터, 브라우저 진입점을 차례로 작성한다. 이번 커밋의 `/stays`는 기록 화면이 아니라 로그인 후 표시되는 임시 화면이다. 프로젝트 루트에서 먼저 `mkdir -p apps/web/src/{api,auth,components,hooks,pages,styles}`로 새 폴더를 만든다.

## 진입점이 사용할 작은 구성 요소부터 둔다

프로젝트 루트에서 `apps/web/index.html`을 새로 만든다. `#root`는 React가 화면을 그릴 자리이고, `<script type="module" src="/src/main.tsx">`가 Vite에 진입 파일을 알려 준다. `<meta name="referrer" content="no-referrer" />`는 다른 사이트로 이동할 때 현재 주소를 `Referer` 헤더로 보내지 않게 한다. 14회차의 공유 링크 주소에는 토큰이 들어가므로 이 설정이 토큰을 다른 사이트에 넘기지 않게 막는다.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#f3efe6" />
    <meta name="referrer" content="no-referrer" />
    <meta
      name="description"
      content="Record your rental's condition at move-in and move-out. Keep photos, notes, and completed reports together."
    />
    <title>Rental Record</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

요청 실패·로딩 표시와 확인 대화상자는 여러 페이지에서 쓰므로 `apps/web/src/components/Feedback.tsx`, `apps/web/src/components/Modal.tsx`에 각각 **전체 파일**을 작성한다. `Feedback.tsx`는 다음 절에서 작성할 `api/client.ts`의 `errorMessage`를 import하므로, 타입 검사는 이 회차의 파일을 모두 작성한 뒤 실행한다.

`Feedback.tsx`:

```tsx
import { errorMessage } from '../api/client';
import s from '../styles/App.module.css';

export function Loading({ label = 'Loading your record…' }: { label?: string }) {
  return (
    <div className={s.loading} role="status">
      <span className={s.spinner} />
      {label}
    </div>
  );
}

export function ErrorPanel({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className={s.errorPanel} role="alert">
      <h2>This could not be loaded</h2>
      <p>{errorMessage(error)}</p>
      {retry && (
        <button className={s.secondary} onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={s.empty}>
      <div className={s.emptyIcon} aria-hidden="true">
        ⌂
      </div>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
```

`Modal.tsx`:

```tsx
import { useEffect, useId, useRef, type ReactNode } from 'react';
import s from '../styles/App.module.css';

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.modal}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
    >
      <div className={s.sectionHeader}>
        <h2 id={titleId}>{title}</h2>
        {onClose && (
          <button className={s.iconButton} onClick={onClose} aria-label="Close dialog">
            ×
          </button>
        )}
      </div>
      {children}
    </dialog>
  );
}
```

이 회차부터 화면을 React로 만든다. React 화면은 구성 요소(component)를 조합해 만든다. 구성 요소는 화면 조각을 돌려주는 함수이고 이름은 대문자로 시작한다. `Feedback.tsx`의 `Loading`, `ErrorPanel`, `EmptyState`가 그 예이다. 함수가 돌려주는 `<div className={s.loading} role="status">...</div>`는 JSX라는 문법이다. HTML처럼 보이지만 TypeScript 파일 안에 화면 구조를 적는 방법이며, JSX를 쓰는 파일은 확장자가 `.tsx`이다. HTML의 `class` 대신 `className`을 쓰고, `{label}`처럼 중괄호 안에는 JavaScript 식을 넣는다. `s.loading`의 `s`는 이 회차 끝에서 작성할 CSS Module에서 가져온 클래스 이름 객체이다.

다른 구성 요소는 태그처럼 쓴다. 뒤의 라우터는 `<Loading label="Checking your session…" />`처럼 `Loading`을 쓰는데, 이때 넘긴 속성들이 함수의 첫 매개변수 객체로 들어온다. 이렇게 부모가 넘기는 입력 값을 props라고 한다. `{ label = 'Loading your record…' }: { label?: string }`은 props 객체에서 `label`을 꺼내고, 값이 없으면 기본 문구를 쓰는 구조 분해이다. `{retry && (<button ...>)}`은 `retry`가 있을 때만 버튼을 그린다. `A && B`는 A가 참일 때만 B를 결과로 쓴다. 여기서는 `retry`가 없으면 결과가 `undefined`가 되어 React가 아무것도 그리지 않는다. `children`은 `<EmptyState title="...">내용</EmptyState>`처럼 태그 사이에 넣은 내용을 받는 prop이다. `role="status"`와 `role="alert"`는 화면 낭독기에 바뀐 내용을 알리는 속성이다. `status`는 화면 낭독기가 읽던 내용을 마친 뒤 알리게 하고, `alert`는 오류를 곧바로 알리게 한다.

`Modal`에는 React의 훅(hook)이 처음 나온다. 훅은 `use`로 시작하는 React 함수로, 구성 요소 함수 안에서 상태나 화면 밖 작업을 다루게 한다. `useRef`는 다시 그려도 유지되지만 바뀌어도 화면을 다시 그리지 않는 값을 담는다. `<dialog ref={ref}>`로 연결하면 `ref.current`가 실제 `<dialog>` 요소를 가리킨다. `useEffect(() => { ... return () => { ... }; }, [])`는 화면을 그린 뒤 실행할 작업을 등록한다. 두 번째 인자 배열의 값이 바뀔 때만 다시 실행하며, 빈 배열이면 처음 한 번만 실행한다. `Modal`은 이 효과에서 브라우저 기본 `<dialog>`를 `showModal()`로 연다. 안에서 돌려주는 함수는 정리 함수이며, 구성 요소가 화면에서 사라질 때 호출되어 열린 대화상자를 닫는다.

`useId()`는 구성 요소마다 겹치지 않는 ID 문자열을 만든다. 이 ID를 제목 `<h2 id={titleId}>`와 `aria-labelledby={titleId}`에 함께 넣으면 화면 낭독기가 그 제목을 대화상자의 이름으로 읽는다. Esc 키를 누르면 `<dialog>`에 `cancel` 이벤트가 생긴다. `onCancel`은 브라우저가 바로 닫는 동작을 `event.preventDefault()`로 막고, `onClose`가 있으면 그 함수를 부른다. `Modal`과 `Feedback`의 구성 요소는 넘겨받은 상태를 표시하기만 하므로 여러 페이지가 함께 쓸 수 있다.

`apps/web/src/hooks/useUnsavedChanges.tsx`도 다음 **전체 파일**로 만든다.

```tsx
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from 'react';
import { useBlocker } from 'react-router-dom';
import { Modal } from '../components/Modal';
import s from '../styles/App.module.css';

const DirtyContext = createContext<((id: string, dirty: boolean) => void) | null>(null);

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Set<string>>(() => new Set());
  const update = useCallback((id: string, changed: boolean) => {
    setEntries((previous) => {
      if (previous.has(id) === changed) return previous;
      const next = new Set(previous);
      if (changed) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const dirty = entries.size > 0;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      currentLocation.pathname + currentLocation.search !==
        nextLocation.pathname + nextLocation.search,
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const signOut = (event: Event) => {
      if (!window.confirm('Discard unsaved changes and sign out?')) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('rental:beforeSignOut', signOut);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('rental:beforeSignOut', signOut);
    };
  }, [dirty]);
  return (
    <DirtyContext.Provider value={update}>
      {children}
      {blocker.state === 'blocked' && (
        <Modal title="Leave without saving?" onClose={() => blocker.reset()}>
          <p>Some entries or selected photos have not been saved.</p>
          <div className={s.actions}>
            <button className={s.primary} onClick={() => blocker.reset()}>
              Stay and save
            </button>
            <button className={s.secondary} onClick={() => blocker.proceed()}>
              Discard and leave
            </button>
          </div>
        </Modal>
      )}
    </DirtyContext.Provider>
  );
}

export function useUnsavedChanges(dirty: boolean) {
  const id = useId();
  const update = useContext(DirtyContext);
  useEffect(() => {
    update?.(id, dirty);
    return () => update?.(id, false);
  }, [id, dirty, update]);
  return null;
}
```

`UnsavedChangesProvider`는 나중에 편집 화면이 등록할 변경 상태를 모은다. `useState`는 현재 값과 그 값을 바꾸는 함수를 `[entries, setEntries]`처럼 짝으로 돌려주는 훅이다. 바꾸는 함수로 새 값을 넣으면 React가 그 값을 쓰는 화면을 다시 그린다. `setEntries((previous) => ...)`처럼 함수를 넘기면 React가 가장 최근 값을 `previous`로 넘겨주며, 바뀐 것이 없을 때 `previous`를 그대로 돌려주면 다시 그리지 않는다. `useCallback(함수, [])`은 의존 배열의 값이 바뀔 때만 새 함수를 만들고, 그 밖에는 다시 그려도 같은 `update` 함수 객체를 돌려준다. 의존 배열은 `useEffect`의 두 번째 인자와 같은 뜻이다. Context는 props로 한 단계씩 넘기지 않아도 아래쪽 구성 요소 어디서든 같은 값을 읽게 하는 React 기능이다. `createContext`로 만든 `DirtyContext`의 `Provider`가 `update`를 공급하고, 아래쪽 화면은 `useContext(DirtyContext)`로 그 값을 읽는다.

편집 화면이 `useUnsavedChanges(dirty)`를 부르면 `useId()`로 만든 화면별 ID가 `Set<string>`에 들어가고, 하나라도 저장 전이면 이동·새로고침·로그아웃 때 확인을 받는다. 이 커밋의 로그인 폼은 이 훅을 쓰지 않는다. `useBlocker`는 앱 안의 이동을 막고 **Leave without saving?** 대화상자에서 **Stay and save** 또는 **Discard and leave**를 고르게 한다. `beforeunload` 이벤트에서는 탭을 닫거나 새로고침하기 전에 브라우저 기본 확인 창을 띄우고, `rental:beforeSignOut` 이벤트를 받으면 `window.confirm`의 **Discard unsaved changes and sign out?** 창으로 로그아웃할지 묻는다.

## API 클라이언트에서 토큰과 오류를 다룬다

`apps/web/src/api/client.ts`를 다음 **전체 파일**로 작성한다.

```ts
type TokenProvider = () => Promise<string | null>;

let getToken: TokenProvider = async () => null;
let onUnauthorized = () => {};

export function configureApi(tokenProvider: TokenProvider, unauthorized: () => void) {
  getToken = tokenProvider;
  onUnauthorized = unauthorized;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  anonymous?: boolean;
}

async function responseFor(path: string, options: RequestOptions = {}) {
  const { body, anonymous, ...init } = options;
  const headers = new Headers(init.headers);
  const token = anonymous ? null : await getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body !== undefined && !(body instanceof FormData))
    headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers,
      cache: 'no-store',
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'The server could not be reached. Check the connection before trying again.',
    );
  }
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    if (response.status === 401 && !anonymous) onUnauthorized();
    throw new ApiError(
      response.status,
      result?.error?.code ?? 'REQUEST_FAILED',
      result?.error?.message ?? 'This request could not be completed. Try again.',
      result?.error?.details,
    );
  }
  return response;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await responseFor(path, options);
  return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
}

export async function photoBlob(
  path: string,
  anonymous = false,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await responseFor(path, { anonymous, signal });
  return response.blob();
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}
```

`configureApi`는 인증 공급자가 토큰을 읽는 함수와 401 처리 함수를 등록하게 한다. `responseFor`는 받은 경로 앞에 `/api`를 붙여 `fetch`를 호출하고, 토큰이 있으면 `Authorization` 헤더에 `Bearer` 토큰을 넣는다. `fetch(주소, 옵션)`은 브라우저가 HTTP 요청을 보내는 기본 함수이며, 응답이 오면 `Response` 객체로 끝나는 Promise를 돌려준다. `response.ok`는 상태가 200~299이면 참이고, `response.json()`은 본문을 읽어 객체로 바꾼다. `cache: 'no-store'`이므로 브라우저 캐시에 남은 이전 응답을 쓰지 않는다. `anonymous: true`로 부르면 토큰을 붙이지 않고, 401이 와도 등록한 401 처리 함수를 부르지 않는다. `RequestOptions extends Omit<RequestInit, 'body'>`는 `fetch` 옵션에서 `body`의 타입만 `unknown`으로 바꿔, 호출자가 객체를 그대로 넘길 수 있게 한다. JSON 본문은 `JSON.stringify`하고, 사진용 `FormData`는 그대로 보낸다. 요청이 취소돼 생긴 `AbortError`는 그대로 다시 던진다. 그 밖에 서버에 닿지 못하면 상태 0의 `ApiError`(`NETWORK_ERROR`)를, 오류 응답이면 응답 본문의 `error.code`·`error.message`·`error.details`를 담은 `ApiError`를 던진다. 본문을 JSON으로 읽지 못하면 `REQUEST_FAILED`와 기본 안내 문구를 쓴다. `api`는 204 응답이면 본문을 읽지 않고 `undefined`를 돌려준다. `api<T>(...): Promise<T>`의 `<T>`는 호출자가 기대하는 응답 모양이다. 예를 들어 `api<User>('/me')`의 결과는 `User`로 다룰 수 있지만, 서버 응답이 실제로 그 모양인지 실행 중에 검사하지는 않는다. `photoBlob`은 뒤 회차에서 사진 바이트를 읽을 때 쓴다.

## 인증 상태를 화면 전체에 공급한다

`apps/web/src/auth/AuthProvider.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { api, configureApi, errorMessage } from '../api/client';
import { Modal } from '../components/Modal';
import s from '../styles/App.module.css';

interface User {
  id: string;
  email: string;
}
interface PublicConfig {
  authMode: 'demo' | 'supabase';
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}
interface AuthContextValue {
  user: User | null;
  ready: boolean;
  config: PublicConfig | null;
  error: string;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<boolean>;
  signUp(email: string, password: string): Promise<boolean>;
  requestReset(email: string): Promise<void>;
  resetPassword(password: string): Promise<void>;
  finishCallback(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const sessionKey = 'rental-record-demo-session';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const client = useRef<SupabaseClient | null>(null);
  const demoToken = useRef<string | null>(null);
  const currentUser = useRef<User | null>(null);
  const signingOut = useRef(false);
  const queryClient = useQueryClient();

  const updateUser = (next: User | null) => {
    currentUser.current = next;
    setUser(next);
  };

  useEffect(() => {
    let live = true;
    let unsubscribe = () => {};
    configureApi(
      async () => {
        if (client.current) {
          const { data } = await client.current.auth.getSession();
          return data.session?.access_token ?? null;
        }
        return demoToken.current;
      },
      () => {
        if (currentUser.current && !signingOut.current) setExpired(true);
      },
    );

    async function initialize() {
      try {
        const settings = await api<PublicConfig>('/config', { anonymous: true });
        if (!live) return;
        setConfig(settings);
        if (settings.authMode === 'supabase') {
          if (!settings.supabaseUrl || !settings.supabaseAnonKey)
            throw new Error('Authentication has not been configured.');
          const { createClient } = await import('@supabase/supabase-js');
          if (!live) return;
          const supabase = createClient(settings.supabaseUrl, settings.supabaseAnonKey, {
            auth: { flowType: 'pkce', detectSessionInUrl: true },
          });
          client.current = supabase;
          const { data } = await supabase.auth.getSession();
          if (data.session)
            updateUser({ id: data.session.user.id, email: data.session.user.email ?? '' });
          const subscription = supabase.auth.onAuthStateChange((_event, session) => {
            if (!live) return;
            if (session) {
              updateUser({ id: session.user.id, email: session.user.email ?? '' });
              setExpired(false);
            } else if (currentUser.current && !signingOut.current) {
              setExpired(true);
            } else updateUser(null);
          });
          unsubscribe = () => subscription.data.subscription.unsubscribe();
        } else {
          demoToken.current = sessionStorage.getItem(sessionKey);
          if (demoToken.current) {
            try {
              const me = await api<User>('/me');
              if (live) updateUser(me);
            } catch {
              demoToken.current = null;
              sessionStorage.removeItem(sessionKey);
            }
          }
        }
      } catch (reason) {
        if (live) setError(errorMessage(reason));
      } finally {
        if (live) setReady(true);
      }
    }
    void initialize();
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  async function signIn(email: string, password: string) {
    const previousId = currentUser.current?.id;
    let next: User;
    if (client.current) {
      const { data, error: authError } = await client.current.auth.signInWithPassword({
        email,
        password,
      });
      if (authError) throw authError;
      next = { id: data.user.id, email: data.user.email ?? email };
    } else {
      const result = await api<{ accessToken: string; user: User }>('/demo/login', {
        method: 'POST',
        body: { email, password },
        anonymous: true,
      });
      demoToken.current = result.accessToken;
      sessionStorage.setItem(sessionKey, result.accessToken);
      next = result.user;
    }
    if (previousId && previousId !== next.id) queryClient.clear();
    updateUser(next);
    setExpired(false);
  }

  async function signOut() {
    if (!window.dispatchEvent(new Event('rental:beforeSignOut', { cancelable: true })))
      return false;
    signingOut.current = true;
    try {
      if (client.current) {
        const { error: authError } = await client.current.auth.signOut();
        if (authError) throw authError;
      }
      demoToken.current = null;
      sessionStorage.removeItem(sessionKey);
      updateUser(null);
      setExpired(false);
      queryClient.clear();
      return true;
    } finally {
      signingOut.current = false;
    }
  }

  function accountClient() {
    if (!client.current)
      throw new Error(
        'Email accounts are available when this app is connected to Supabase. Use a demo account here.',
      );
    return client.current;
  }

  async function signUp(email: string, password: string) {
    const { data, error: authError } = await accountClient().auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (authError) throw authError;
    return Boolean(data.session);
  }

  async function requestReset(email: string) {
    const { error: authError } = await accountClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (authError) throw authError;
  }

  async function resetPassword(password: string) {
    const { error: authError } = await accountClient().auth.updateUser({ password });
    if (authError) throw authError;
  }

  async function finishCallback() {
    const supabase = accountClient();
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      const code = new URLSearchParams(window.location.search).get('code');
      if (!code)
        throw new Error('This sign-in link is incomplete or has expired. Request a new link.');
      const { error: authError } = await supabase.auth.exchangeCodeForSession(code);
      if (authError) throw authError;
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        ready,
        config,
        error,
        signIn,
        signOut,
        signUp,
        requestReset,
        resetPassword,
        finishCallback,
      }}
    >
      {children}
      {expired && <SessionDialog email={user?.email ?? ''} signIn={signIn} />}
    </AuthContext.Provider>
  );
}

function SessionDialog({ email, signIn }: { email: string; signIn: AuthContextValue['signIn'] }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title="Sign in to continue">
      <p>Your session has ended. Your unsaved entries are still on this page.</p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          try {
            await signIn(email, password);
          } catch (reason) {
            setError(errorMessage(reason));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className={s.field}>
          Email
          <input type="email" value={email} readOnly autoComplete="username" />
        </label>
        <label className={s.field}>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            autoFocus
          />
        </label>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <button className={s.primary} disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </Modal>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider is missing.');
  return context;
}
```

인증 상태도 앞의 `DirtyContext`처럼 Context로 공급한다. `createContext`로 만든 `AuthContext`는 `user`, `ready`, 로그인·로그아웃 함수를 담는다. `AuthProvider`가 돌려주는 `<AuthContext.Provider value={...}>` 안쪽의 구성 요소는 `useAuth()`로 이 값을 읽는다. `useAuth`는 내부에서 `useContext(AuthContext)`를 부르는 함수이다. `const [user, setUser] = useState<User | null>(null)`의 처음 값 `null`은 아직 로그인 사용자가 없다는 상태이다. `useEffect(..., [])`는 처음 그린 뒤 한 번 실행되어 `configureApi`를 등록하고 `/api/config`를 읽는다. `sessionStorage`는 브라우저가 탭마다 따로 보관하는 저장소로, 새로고침해도 남지만 탭을 닫으면 지워진다. 데모 모드에서는 `sessionStorage`의 `rental-record-demo-session` 키에 남은 토큰으로 `/api/me`를 확인하고, 실패하면 그 토큰을 지운다. Supabase 모드에서는 세션과 인증 상태 변경을 구독한다. 이때 `await import('@supabase/supabase-js')`로 Supabase 라이브러리를 실행 중에 불러온다. 파일 맨 위의 `import`와 달리 그 줄이 실행될 때만 모듈을 읽으므로, 빌드할 때 이 라이브러리는 별도 파일로 나뉘고 데모 모드의 화면은 그 파일을 받지 않는다. 한 번만 등록한 콜백이 최신 토큰과 사용자를 읽어야 하므로 `demoToken`과 `currentUser`는 `useState`가 아니라 `useRef`에 둔다. `live` 변수는 정리 함수가 실행된 뒤 도착한 응답이 상태를 바꾸지 못하게 한다. `ready`가 참이 되기 전에는 보호된 페이지가 로그인 여부를 판단하지 않는다. 그래서 새로고침 직후 토큰을 확인하는 동안 로그인 화면으로 잘못 이동하지 않는다.

데모 로그인 흐름은 `signIn` → `api('/demo/login', { anonymous: true })` → 토큰을 `demoToken`과 `sessionStorage`에 저장 → `updateUser(next)`이다. 실제 호출에는 `method: 'POST'`와 이메일·비밀번호 `body`도 함께 넘긴다. 다른 사용자로 바뀌면 `useQueryClient()`로 꺼낸 `queryClient`의 `clear()`로 이전 사용자의 캐시를 비운다. `signOut`은 먼저 취소할 수 있는 `rental:beforeSignOut` 이벤트를 보내고, 저장 전 변경 때문에 사용자가 취소하면 `false`를 돌려주고, 진행하면 토큰과 캐시를 지운다. `window.dispatchEvent(new Event('rental:beforeSignOut', { cancelable: true }))`는 앞의 `useUnsavedChanges`가 `window.addEventListener`로 등록한 함수를 부르고, 그 함수가 `event.preventDefault()`를 부르면 `false`를 돌려준다. Supabase의 가입·재설정·콜백 함수는 데모 로그인과 별개의 경로이다. `useAuth`는 공급자 밖에서 호출하면 `AuthProvider is missing.` 오류를 던진다. 로그인한 상태에서 401을 받으면 `expired`가 참이 되어 **Sign in to continue** 대화상자를 띄운다. 이 대화상자는 기존 화면 위에 뜨므로, 화면의 입력을 그대로 둔 채 다시 로그인할 수 있다.

## 로그인 폼과 라우터를 연결한다

`apps/web/src/pages/AuthPage.tsx`와 `apps/web/src/pages/LandingPage.tsx`를 각각 **전체 파일**로 작성한다.

`AuthPage.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { errorMessage } from '../api/client';
import { ErrorPanel, Loading } from '../components/Feedback';
import s from '../styles/App.module.css';

export function AuthPage({ mode }: { mode: 'login' | 'signup' | 'forgot' | 'reset' }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const title = {
    login: 'Welcome back',
    signup: 'Create an account',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
  }[mode];
  useEffect(() => {
    setError('');
    setMessage('');
    setPassword('');
    setConfirmation('');
  }, [mode]);
  if (!auth.ready) return <Loading />;
  if (auth.error)
    return <ErrorPanel error={new Error(auth.error)} retry={() => window.location.reload()} />;
  if (auth.config?.authMode === 'demo' && mode !== 'login')
    return (
      <section className={s.authCard}>
        <h1>Email accounts</h1>
        <p>
          This local demo uses the two sample accounts. Sign-up and password emails are available
          when the app is connected to Supabase.
        </p>
        <Link className={s.primary} to="/login">
          Use a demo account
        </Link>
      </section>
    );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if ((mode === 'signup' || mode === 'reset') && password !== confirmation)
        throw new Error('The passwords do not match.');
      if (mode === 'login') {
        await auth.signIn(email.trim(), password);
        const from = (location.state as { from?: string } | null)?.from;
        navigate(from?.startsWith('/') && !from.startsWith('//') ? from : '/stays', {
          replace: true,
        });
      } else if (mode === 'signup') {
        const signedIn = await auth.signUp(email.trim(), password);
        if (signedIn) navigate('/stays', { replace: true });
        else
          setMessage(
            'Check your email for a confirmation link. After confirming, you can sign in.',
          );
      } else if (mode === 'forgot') {
        await auth.requestReset(email.trim());
        setMessage('If an account uses this email, a password reset link will be sent to it.');
      } else {
        await auth.resetPassword(password);
        setMessage('Your password has been updated.');
        setPassword('');
        setConfirmation('');
      }
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={s.authCard}>
      <p className={s.eyebrow}>Rental Record</p>
      <h1>{title}</h1>
      <p className={s.muted}>
        {mode === 'login'
          ? 'Sign in to open your records.'
          : mode === 'signup'
            ? 'Keep your records in one place.'
            : mode === 'forgot'
              ? 'We will send a link to your email address.'
              : 'Use at least 8 characters.'}
      </p>
      {auth.config?.authMode === 'demo' && (
        <div className={s.demoBox}>
          <strong>Local demo accounts</strong>
          <p>Use Jordan for sample records, or Taylor for a separate account.</p>
          <div className={s.actions}>
            {['jordan', 'taylor'].map((name) => (
              <button
                key={name}
                className={s.secondary}
                type="button"
                onClick={() => {
                  setEmail(`${name}@example.com`);
                  setPassword('demo-pass-123');
                }}
              >
                {name === 'jordan' ? 'Use Jordan' : 'Use Taylor'}
              </button>
            ))}
          </div>
          <p className={s.smallNote}>
            Password: <code>demo-pass-123</code>
          </p>
        </div>
      )}
      <form onSubmit={submit}>
        {mode !== 'reset' && (
          <label className={s.field}>
            Email
            <input
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
        )}
        {mode !== 'forgot' && (
          <label className={s.field}>
            Password
            <input
              type="password"
              name="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={mode === 'login' ? 1 : 8}
              required
            />
          </label>
        )}
        {(mode === 'signup' || mode === 'reset') && (
          <label className={s.field}>
            Confirm password
            <input
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              minLength={8}
              required
            />
          </label>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className={s.success} role="status">
            {message}
          </p>
        )}
        <button className={`${s.primary} ${s.fullWidth}`} disabled={busy}>
          {busy
            ? 'Please wait…'
            : {
                login: 'Sign in',
                signup: 'Create account',
                forgot: 'Send reset link',
                reset: 'Update password',
              }[mode]}
        </button>
      </form>
      {mode === 'login' && auth.config?.authMode !== 'demo' && (
        <div className={s.authLinks}>
          <Link to="/forgot-password">Forgot password?</Link>
          <Link to="/signup">Create an account</Link>
        </div>
      )}
      {mode !== 'login' && (
        <p className={s.authLinks}>
          <Link to="/login">Back to sign in</Link>
          {message && mode === 'reset' && <Link to="/stays">Open my records</Link>}
        </p>
      )}
    </section>
  );
}

export function CallbackPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!auth.ready || auth.config?.authMode !== 'supabase') return;
    let cancelled = false;
    void auth
      .finishCallback()
      .then(() => {
        if (!cancelled) navigate('/stays', { replace: true });
      })
      .catch((reason) => {
        if (!cancelled) setError(errorMessage(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [auth.ready, auth.config?.authMode, navigate]);
  return error ? (
    <section className={s.authCard}>
      <ErrorPanel error={new Error(error)} />
      <Link to="/login">Return to sign in</Link>
    </section>
  ) : (
    <Loading label="Completing sign-in…" />
  );
}
```

`LandingPage.tsx`:

```tsx
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import s from '../styles/App.module.css';

export function LandingPage() {
  const { user, config } = useAuth();
  return (
    <>
      <section className={s.hero}>
        <div className={s.heroCopy}>
          <p className={s.eyebrow}>Private condition records for renters</p>
          <h1>
            Write down what was there
            <br />
            before memory gets fuzzy.
          </h1>
          <p className={s.heroDescription}>
            Make a room-by-room record when you move in. Return to the same checklist when you move
            out, with the old notes and photos still beside it.
          </p>
          <div className={s.actions}>
            <Link className={s.primary} to={user ? '/stays' : '/login'}>
              {user
                ? 'Open my records'
                : config?.authMode === 'demo'
                  ? 'Open the demo'
                  : 'Start a record'}{' '}
              <span aria-hidden="true">→</span>
            </Link>
            <a className={s.textLink} href="#how-it-works">
              How it works
            </a>
          </div>
          <p className={s.smallNote}>
            Your photos and notes stay private until you share a report.
          </p>
        </div>
        <div className={s.sampleReport} aria-label="Example condition record">
          <div className={s.sampleHeader}>
            <span>CONDITION RECORD / 0042</span>
            <span>Living room</span>
          </div>
          <div className={s.sampleTitle}>
            <div>
              <span className={s.meta}>ITEM</span>
              <h2>Walls</h2>
            </div>
            <span className={s.sampleStatus}>Issue noted</span>
          </div>
          <div className={s.samplePair}>
            <div className={s.sampleVisit}>
              <span className={s.meta}>MOVE-IN · AUG 14, 2026</span>
              <p>Small scuff below the window.</p>
              <span className={s.photoReference}>PHOTO 01 · SAVED</span>
            </div>
            <div className={s.sampleVisit}>
              <span className={s.meta}>MOVE-OUT · MAY 31, 2027</span>
              <p>Scuff photographed at the same location.</p>
              <span className={s.photoReference}>PHOTO 02 · SAVED</span>
            </div>
          </div>
          <div className={s.sampleFooter}>
            <span>Same checklist item</span>
            <span>Two dated visits</span>
          </div>
        </div>
      </section>
      <section id="how-it-works" className={s.howSection}>
        <div className={s.howHeading}>
          <p className={s.eyebrow}>What belongs in the record</p>
          <h2>Enough detail to recognize the place later.</h2>
        </div>
        <div className={s.workflow}>
          <ol className={s.recordFields}>
            <li>
              <span>01</span>
              <strong>The room and item</strong>
              <small>Kitchen · Countertop</small>
            </li>
            <li>
              <span>02</span>
              <strong>What you observed</strong>
              <small>Condition and a plain-language note</small>
            </li>
            <li>
              <span>03</span>
              <strong>Useful evidence</strong>
              <small>Visit date and up to five photos</small>
            </li>
          </ol>
          <aside className={s.processNote}>
            <span className={s.meta}>USE THE RECORD TWICE</span>
            <h3>Move in first. Move out later.</h3>
            <p>
              Completed reports stay fixed. When it is time to leave, the move-in report becomes the
              reference instead of a fresh blank form.
            </p>
            <p>Print a copy or share one report with a link you can revoke.</p>
          </aside>
        </div>
      </section>
    </>
  );
}
```

`AuthPage`의 `email`, `password`, `busy`, `error`는 `useState`로 관리한다. 폼 `onSubmit`은 `event.preventDefault()`로 페이지 전체 새로고침을 막고 `auth.signIn`을 기다린다. 성공하면 `useNavigate()`가 돌려준 `navigate` 함수로 원래 가려던 주소 `from` 또는 `/stays`로 이동한다. `useNavigate`와 `useLocation`은 주소 이동을 다루는 React Router 라이브러리의 훅이다. `navigate(주소)`는 페이지 전체를 새로 불러오지 않고 주소와 화면만 바꾼다. `useLocation()`은 현재 주소 정보를 객체로 돌려주며, `from`은 그 객체의 `state`에 라우터가 넣어 둔 값이다. `from`은 `/`로 시작하고 `//`로 시작하지 않을 때만 쓰므로, 로그인 뒤 다른 사이트 주소로 이동하지 않는다. 실패하면 `role="alert"`에 오류를 표시한다. 데모 버튼은 예제 계정의 입력 값을 채울 뿐 로그인 요청 자체를 보내지는 않는다. `useEffect(..., [mode])`는 로그인·가입·재설정 모드가 바뀔 때 이전 메시지와 비밀번호를 지운다. Supabase 가입과 비밀번호 재설정은 실제 Supabase 모드에서만 사용할 수 있다.

`apps/web/src/router.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import {
  createBrowserRouter,
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useRouteError,
} from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from './auth/AuthProvider';
import { UnsavedChangesProvider } from './hooks/useUnsavedChanges';
import { errorMessage } from './api/client';
import { ErrorPanel, Loading } from './components/Feedback';
import { LandingPage } from './pages/LandingPage';
import { AuthPage, CallbackPage } from './pages/AuthPage';
import s from './styles/App.module.css';

function AppLayout() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  return (
    <UnsavedChangesProvider>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className={s.siteHeader}>
        <Link className={s.brand} to={auth.user ? '/stays' : '/'} aria-label="Rental Record home">
          <span className={s.brandMark} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M4 10 12 4l8 6v10H4V10Z" stroke="currentColor" strokeWidth="1.6" />
              <path d="m8 13 3 3 5-5" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </span>
          Rental Record
        </Link>
        <nav className={s.mainNav} aria-label="Main navigation">
          {auth.config?.authMode === 'demo' && <span className={s.demoTag}>Local demo</span>}
          {auth.user ? (
            <button
              className={s.textButton}
              onClick={async () => {
                try {
                  if (await auth.signOut()) navigate('/login');
                } catch (reason) {
                  setError(errorMessage(reason));
                }
              }}
            >
              Sign out
            </button>
          ) : (
            <Link className={s.secondary} to="/login">
              Sign in
            </Link>
          )}
        </nav>
      </header>
      {error && (
        <div className={s.banner} role="alert">
          {error}
        </div>
      )}
      <main id="main" className={s.main}>
        <Outlet />
      </main>
      <footer className={s.footer}>
        <span>Rental Record</span>
        <span>Photos, notes, and the details you want to keep.</span>
      </footer>
    </UnsavedChangesProvider>
  );
}

function Protected() {
  const auth = useAuth();
  const location = useLocation();
  if (!auth.ready) return <Loading label="Checking your session…" />;
  if (auth.error)
    return <ErrorPanel error={new Error(auth.error)} retry={() => window.location.reload()} />;
  if (!auth.user)
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

function RecordsPlaceholder() {
  return (
    <section className={s.empty}>
      <h1>You are signed in</h1>
      <p>The rental record screens are the next feature.</p>
    </section>
  );
}

function RouteError() {
  const error = useRouteError();
  return (
    <main className={s.main}>
      <ErrorPanel error={error} />
      <p>
        <Link to="/">Return home</Link>
      </p>
    </main>
  );
}

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <LandingPage /> },
      { path: '/login', element: <AuthPage mode="login" /> },
      { path: '/signup', element: <AuthPage mode="signup" /> },
      { path: '/forgot-password', element: <AuthPage mode="forgot" /> },
      { path: '/reset-password', element: <AuthPage mode="reset" /> },
      { path: '/auth/callback', element: <CallbackPage /> },
      {
        element: <Protected />,
        children: [{ path: '/stays', element: <RecordsPlaceholder /> }],
      },
      {
        path: '*',
        element: (
          <section className={s.empty}>
            <h1>Page not found</h1>
            <p>This address does not match a page.</p>
            <Link to="/">Go home</Link>
          </section>
        ),
      },
    ],
  },
]);
```

React Router는 주소에 따라 보여 줄 구성 요소를 고른다. 그 목록을 정하는 `createBrowserRouter([...])`의 각 객체는 `path`(주소)와 `element`(그릴 구성 요소)를 짝짓는다. `children` 안의 경로는 부모 `element` 안의 `<Outlet />` 자리에 그려지므로, 모든 페이지가 `AppLayout`의 머리글 아래에 표시된다. `/stays`는 `path` 없이 `element: <Protected />`만 둔 묶음의 `children`이라 `Protected`가 통과시킬 때만 보인다. `path: '*'`는 위 경로에 맞지 않는 나머지 주소를 받는다. 최상위 경로의 `errorElement: <RouteError />`는 화면을 그리다 오류가 나면 대신 보여 줄 화면이고, `RouteError` 안의 `useRouteError()`가 그 오류를 읽어 `ErrorPanel`에 넘긴다. `<Link to="/login">`은 앞의 `navigate`처럼 페이지 전체를 새로 불러오지 않고 주소와 화면만 바꾸는 링크이다.

라우터의 `Protected`는 `ready`가 될 때까지 **Checking your session…**을 보여 주고, 사용자가 없으면 `<Navigate to="/login" replace ... />`로 이동하면서 원래 주소(`location.pathname + location.search`)를 `state.from`에 보관한다. `replace`는 이 이동을 방문 기록에 새로 쌓지 않으므로 뒤로 가기를 눌러도 보호된 주소와 로그인 화면 사이를 오가지 않는다. 로그인 뒤 `AuthPage`가 그 주소를 다시 사용한다. `AppLayout`의 `<Outlet />`은 현재 자식 페이지가 표시되는 자리이다. 헤더의 **Sign out**은 `auth.signOut()`이 `true`를 돌려줄 때만 `/login`으로 이동하므로, 저장 전 변경 확인에서 취소하면 현재 화면에 남는다. 현재 `/stays`는 `RecordsPlaceholder`이다. 기록 목록·설정·점검·보고서 페이지는 아직 만들지 않았다.

마지막으로 `apps/web/src/main.tsx`를 다음 **전체 파일**로 작성한다.

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from './auth/AuthProvider';
import { router } from './router';
import './styles/global.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 15_000, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
```

`index.html`의 `#root` → `ReactDOM.createRoot` → `QueryClientProvider` → `AuthProvider` → `RouterProvider` 순서로 감싼다. `ReactDOM.createRoot(document.getElementById('root')!)`는 `index.html`의 빈 `<div id="root">`를 React가 화면을 그릴 자리로 정하고, `.render(...)`가 그 안에 앱 전체를 그린다. TanStack Query(`@tanstack/react-query`)는 서버에서 읽은 데이터를 캐시에 보관하는 라이브러리이다. 여러 화면이 같은 데이터를 요청해도 한 번만 받아 오고, 필요할 때 다시 읽게 한다. 실제 조회 훅 `useQuery`는 12회차에서 처음 쓴다. 서버에서 다시 읽을 데이터는 이 라이브러리의 QueryClient가 관리하고, 로그인 상태는 AuthProvider가 공급하며, RouterProvider가 주소에 맞는 화면을 고른다. 어느 공급자든 빠지면 그 아래의 훅이 필요한 상태를 읽지 못한다. 예를 들어 `AuthProvider`는 로그인 사용자가 바뀔 때 `queryClient.clear()`를 부르므로 `QueryClientProvider` 안쪽에 있어야 한다. `QueryClient`의 기본값 `staleTime: 15_000`은 받은 데이터를 15초 동안 새것으로 보고, `retry: 1`은 실패한 조회를 한 번만 다시 시도하며, `refetchOnWindowFocus: false`는 창으로 돌아올 때 자동으로 다시 읽지 않는다. `React.StrictMode`는 개발 중에 `useEffect`의 효과를 한 번 더 실행해 정리 함수가 빠졌는지 드러낸다.

## 스타일 파일을 연결한다

`apps/web/src/styles/global.css`, `apps/web/src/styles/App.module.css`, `apps/web/src/vite-env.d.ts`를 각각 다음 **전체 파일**로 작성한다. CSS는 길어서 동작 설명 뒤에 둔다. `global.css`는 기본 글꼴·초점·skip link를, CSS Module은 페이지별 클래스 이름을 맡는다. 이름이 `.module.css`로 끝나는 파일은 빌드할 때 클래스 이름이 다른 파일과 겹치지 않는 고유한 이름으로 바뀐다. 코드에서 `import s from '../styles/App.module.css'`로 가져오면 `s`는 원래 이름과 바뀐 이름을 짝지은 객체가 된다. 그래서 화면의 `className={s.primary}`는 `App.module.css`의 `.primary`를 가리킨다.

`global.css`:

```css
@import './print.css';

:root {
  font-family:
    Arial,
    'Helvetica Neue',
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    sans-serif;
  color: #252925;
  background: #f3efe6;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  line-height: 1.55;
  --ink: #20241f;
  --muted: #686b63;
  --green: #275c55;
  --accent: #a5482b;
  --line: #ccc5b8;
  --paper: #fffdf8;
  --red: #9c342f;
}

* {
  box-sizing: border-box;
}
body {
  margin: 0;
  min-width: 320px;
  background: #f3efe6;
}
button,
input,
select,
textarea {
  font: inherit;
}
button,
a,
input,
select,
textarea {
  -webkit-tap-highlight-color: transparent;
}
button {
  cursor: pointer;
}
button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
a {
  color: var(--green);
  text-underline-offset: 4px;
}
a:hover {
  color: #173f3a;
}
h1,
h2,
h3,
h4,
p {
  margin-top: 0;
}
h1,
h2,
h3,
h4 {
  line-height: 1.25;
  color: var(--ink);
}
h1 {
  font-size: clamp(2rem, 3vw, 2.85rem);
  letter-spacing: -0.045em;
  margin-bottom: 0.7rem;
}
h2 {
  font-size: 1.3rem;
  letter-spacing: -0.025em;
  margin-bottom: 0.8rem;
}
h3 {
  font-size: 1.08rem;
  margin-bottom: 0.6rem;
}
h4 {
  font-size: 0.95rem;
}
p {
  margin-bottom: 1rem;
}
button:focus-visible,
a:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible {
  outline: 3px solid #cd8c43;
  outline-offset: 3px;
}
input,
select,
textarea {
  width: 100%;
  border: 1px solid #aaa396;
  border-radius: 2px;
  background: #fffdf8;
  color: #252925;
  padding: 11px 12px;
  min-height: 44px;
}
input::placeholder,
textarea::placeholder {
  color: #84847d;
}
input:read-only,
select:disabled,
textarea:read-only {
  background: #ebe7de;
  color: #66675f;
}
textarea {
  resize: vertical;
  min-height: 90px;
}
input[type='checkbox'],
input[type='radio'] {
  width: 18px;
  min-height: 18px;
  height: 18px;
  margin: 0;
  accent-color: var(--green);
  flex-shrink: 0;
}
fieldset {
  padding: 0;
  border: 0;
  margin: 0;
  min-width: 0;
}
img {
  display: block;
  max-width: 100%;
}
code {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.88em;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.skip-link {
  position: fixed;
  opacity: 0;
  pointer-events: none;
  left: 16px;
  top: -80px;
  z-index: 100;
  background: white;
  padding: 12px 18px;
  border-radius: 6px;
}
.skip-link:focus {
  top: 12px;
  opacity: 1;
  pointer-events: auto;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    scroll-behavior: auto !important;
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

`App.module.css`:

```css
.main {
  max-width: 1120px;
  margin: 0 auto;
  padding: 52px 32px 78px;
  min-height: calc(100vh - 170px);
}
.siteHeader {
  min-height: 76px;
  padding: 14px max(32px, calc((100vw - 1056px) / 2));
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: center;
  background: #f3efe6;
  border-bottom: 2px solid var(--ink);
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  font-size: 1rem;
  color: var(--ink);
  font-weight: 750;
  letter-spacing: -0.02em;
  text-decoration: none;
  white-space: nowrap;
}
.brandMark {
  display: inline-grid;
  place-items: center;
  height: 33px;
  width: 33px;
  border: 1px solid var(--ink);
  border-radius: 0;
  background: transparent;
  color: var(--ink);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.62rem;
  letter-spacing: 0.04em;
}
.mainNav {
  display: flex;
  align-items: center;
  gap: 24px;
  font-size: 0.84rem;
}
.mainNav > a {
  text-decoration: none;
  font-weight: 650;
}
.userEmail {
  max-width: 210px;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--muted);
  font-size: 0.8rem;
}
.demoTag {
  background: transparent;
  color: #6c5d48;
  border-left: 1px solid #9f9584;
  border-radius: 0;
  padding: 2px 0 2px 10px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.66rem;
  font-weight: 600;
  white-space: nowrap;
}
.footer {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  max-width: 1056px;
  padding: 20px 0;
  margin: 0 auto;
  border-top: 1px solid #8e887c;
  color: var(--muted);
  font-size: 0.74rem;
}
.footer > span:first-child {
  font-weight: 650;
}
.primary,
.secondary,
.danger {
  border-radius: 2px;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
  padding: 11px 17px;
  min-height: 44px;
  line-height: 1.35;
  font-size: 0.88rem;
  font-weight: 700;
  border: 1px solid transparent;
  text-decoration: none;
  white-space: nowrap;
}
.primary {
  background: var(--accent);
  color: #fff;
}
.primary:hover:not(:disabled) {
  background: #81351f;
  color: #fff;
}
.secondary {
  background: #fffdf8;
  border-color: #8f8a80;
  color: var(--ink);
}
.secondary:hover:not(:disabled) {
  background: #e9e3d8;
  color: var(--ink);
}
.danger {
  background: #a73837;
  color: #fff;
}
.danger:hover:not(:disabled) {
  background: #862928;
}
.textButton,
.dangerLink {
  border: 0;
  background: none;
  padding: 7px 0;
  font-size: 0.84rem;
  line-height: 1.4;
  color: var(--green);
  text-decoration: underline;
  text-underline-offset: 4px;
  font-weight: 600;
}
.dangerLink {
  color: var(--red);
}
.textLink {
  font-weight: 600;
  font-size: 0.9rem;
}
.iconButton {
  border: 0;
  background: #e9e3d8;
  border-radius: 1px;
  width: 34px;
  height: 34px;
  font-size: 1.4rem;
  line-height: 1;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.fullWidth {
  width: 100%;
}
.eyebrow {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #82523e;
  margin-bottom: 12px;
}
.muted {
  color: var(--muted);
}
.lead {
  color: var(--muted);
  font-size: 0.98rem;
  max-width: 660px;
  margin-bottom: 0;
}
.smallNote {
  color: var(--muted);
  font-size: 0.77rem;
  line-height: 1.55;
  margin: 12px 0 0;
}
.pageHeading {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: flex-end;
  margin-bottom: 30px;
  padding-bottom: 24px;
  border-bottom: 1px solid #8e887c;
}
.backLink {
  display: block;
  font-size: 0.8rem;
  margin-bottom: 17px;
  text-decoration: none;
  color: var(--muted);
}
.panel {
  background: #fffdf8;
  border: 1px solid var(--line);
  border-radius: 2px;
  padding: 27px;
  margin-bottom: 24px;
}
.panel > p:last-child {
  margin-bottom: 0;
}
.narrow {
  max-width: 820px;
}
.sectionHeader {
  display: flex;
  gap: 16px;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18px;
}
.sectionHeader h2,
.sectionHeader h3,
.sectionHeader h4,
.sectionHeader p {
  margin: 0;
}
.badge {
  display: inline-block;
  background: transparent;
  color: #4f625c;
  border: 1px solid #a9aea4;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.66rem;
  font-weight: 600;
  border-radius: 0;
  padding: 4px 7px;
  white-space: nowrap;
}
.field {
  display: flex;
  flex-direction: column;
  position: relative;
  gap: 7px;
  font-size: 0.82rem;
  font-weight: 600;
  color: #3c5355;
  margin-bottom: 19px;
}
.field .optional {
  position: absolute;
  right: 0;
  top: 0;
  font-size: 0.72rem;
  font-weight: 400;
}
.optional {
  color: #7b8989;
  font-weight: 400;
}
.required {
  color: #8b4c34;
  font-size: 0.7rem;
  font-weight: 400;
}
.fieldError {
  color: var(--red);
  font-size: 0.75rem;
  font-weight: 400;
}
.formGrid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 20px;
}
.wideField {
  grid-column: 1 / -1;
}
.form {
  margin-top: 24px;
}
.roomPicker {
  margin: 16px 0 28px;
}
.roomPicker legend {
  font-size: 0.94rem;
  font-weight: 650;
  margin-bottom: 8px;
}
.roomPicker p {
  font-size: 0.84rem;
}
.checkGrid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.checkCard {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 13px;
  border: 1px solid var(--line);
  border-radius: 1px;
  font-size: 0.86rem;
  cursor: pointer;
}
.checkCard:has(input:checked) {
  border-color: #5f736d;
  background: #e5ebe4;
}
.error {
  border-left: 3px solid #ba514c;
  padding: 12px 15px;
  background: #fbefeb;
  color: #923c37;
  font-size: 0.85rem;
  border-radius: 3px;
  overflow-wrap: anywhere;
}
.success {
  padding: 13px 16px;
  border: 1px solid #c7ded0;
  background: #edf6f0;
  color: #2e624c;
  border-radius: 1px;
  font-size: 0.88rem;
}
.successText {
  color: #397451;
  font-size: 0.85rem;
}
.notice,
.unsavedNotice {
  padding: 15px 19px;
  background: #e8eee7;
  border: 1px solid #bcc8bd;
  border-radius: 1px;
  font-size: 0.84rem;
  color: #42625b;
  margin-bottom: 22px;
}
.notice p:last-child {
  margin-bottom: 0;
}
.unsavedNotice {
  background: #faf1df;
  color: #796139;
  border-color: #ead8b6;
}
.banner {
  text-align: center;
  background: #fbefeb;
  padding: 10px;
  color: var(--red);
}
.loading {
  padding: 70px 20px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 13px;
  color: var(--muted);
}
.spinner {
  width: 19px;
  height: 19px;
  border: 2px solid #c8d7cd;
  border-top-color: var(--green);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.empty {
  text-align: left;
  padding: 42px 0;
  background: transparent;
  border-top: 2px solid var(--ink);
  border-bottom: 1px solid var(--line);
  border-radius: 0;
}
.empty p {
  color: var(--muted);
  max-width: 490px;
  margin: 0 0 23px;
}
.emptyIcon {
  font-size: 2.7rem;
  margin-bottom: 17px;
  color: #749388;
}
.errorPanel {
  background: #fff;
  border: 1px solid #eccfc5;
  padding: 30px;
  border-radius: 10px;
  margin: 25px 0;
}
.errorPanel p {
  color: var(--muted);
}
.modal {
  width: min(550px, calc(100% - 32px));
  max-height: calc(100dvh - 48px);
  padding: 28px;
  border: 1px solid var(--line);
  border-radius: 2px;
  box-shadow: 8px 8px 0 #20241f26;
  color: #26383b;
}
.modal::backdrop {
  background: #172b3680;
}
.modal .sectionHeader {
  margin-bottom: 21px;
}
.modal > p {
  color: var(--muted);
  font-size: 0.9rem;
}
.modal form {
  margin-top: 20px;
}
.authCard {
  max-width: 470px;
  margin: 24px auto 60px;
  background: #fffdf8;
  border: 1px solid var(--line);
  border-top: 4px solid var(--ink);
  border-radius: 0;
  padding: 34px;
}
.authCard h1 {
  font-size: 1.8rem;
}
.authCard > p {
  font-size: 0.9rem;
}
.authCard form {
  margin-top: 26px;
}
.authLinks {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  font-size: 0.8rem;
  margin-top: 22px;
}
.demoBox {
  background: #ece5d8;
  border: 1px solid #cdc1ae;
  padding: 18px;
  border-radius: 1px;
  font-size: 0.83rem;
  margin-top: 24px;
}
.demoBox p {
  margin: 7px 0 13px;
}
.demoBox .secondary {
  background: #fffdf7;
  padding: 8px 13px;
}

.hero {
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(390px, 0.92fr);
  gap: clamp(48px, 7vw, 92px);
  align-items: end;
  padding: 66px 0 82px;
}
.heroCopy {
  padding-bottom: 18px;
}
.hero h1 {
  max-width: 700px;
  font-weight: 780;
  font-size: clamp(3rem, 5.5vw, 5.2rem);
  letter-spacing: -0.065em;
  line-height: 0.98;
  margin-bottom: 32px;
}
.heroDescription {
  font-size: 1.02rem;
  line-height: 1.75;
  color: #5e615a;
  max-width: 560px;
  margin-bottom: 30px;
}
.hero .smallNote {
  font-size: 0.72rem;
  margin-top: 24px;
}
.sampleReport {
  padding: 0;
  background: #fffdf8;
  border: 1px solid #8e887c;
  border-top: 5px solid var(--ink);
  border-radius: 0;
  box-shadow: 10px 10px 0 #d8d0c2;
}
.sampleHeader {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  padding: 12px 16px;
  border-bottom: 1px solid #8e887c;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.62rem;
  letter-spacing: 0.06em;
  color: #5f625b;
}
.sampleTitle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 24px 22px 18px;
}
.sampleTitle h2 {
  font-size: 1.65rem;
  margin: 4px 0 0;
}
.sampleStatus {
  color: #78492f;
  border-bottom: 2px solid #b66b45;
  padding-bottom: 3px;
  font-size: 0.76rem;
  font-weight: 700;
}
.samplePair {
  display: grid;
  grid-template-columns: 1fr;
  border-top: 1px solid #cfc7ba;
}
.meta {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.61rem;
  color: #73756e;
  letter-spacing: 0.07em;
}
.sampleVisit {
  display: grid;
  grid-template-columns: minmax(130px, 0.8fr) 1.5fr auto;
  gap: 18px;
  align-items: baseline;
  padding: 20px 22px;
  border-bottom: 1px solid #cfc7ba;
}
.sampleVisit p {
  font-size: 0.82rem;
  color: #4f534d;
  margin: 0;
  line-height: 1.55;
}
.photoReference {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.56rem;
  color: #5c6863;
  white-space: nowrap;
}
.sampleFooter {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  padding: 12px 22px;
  background: #e9e3d8;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.59rem;
  color: #65655f;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.howSection {
  display: grid;
  grid-template-columns: 0.75fr 1.25fr;
  gap: clamp(45px, 8vw, 110px);
  border-top: 2px solid var(--ink);
  padding: 52px 0 24px;
}
.howHeading h2 {
  max-width: 330px;
  font-size: clamp(1.8rem, 3vw, 2.7rem);
  line-height: 1.08;
}
.workflow {
  display: grid;
  grid-template-columns: 1.1fr 0.9fr;
  gap: 38px;
}
.recordFields {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid #817b70;
}
.recordFields li {
  display: grid;
  grid-template-columns: 34px 1fr;
  gap: 3px 14px;
  padding: 16px 0;
  border-bottom: 1px solid var(--line);
}
.recordFields li > span {
  grid-row: 1 / span 2;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.64rem;
  color: #8a5540;
}
.recordFields strong {
  font-size: 0.9rem;
}
.recordFields small {
  color: var(--muted);
  font-size: 0.75rem;
}
.processNote {
  padding-left: 22px;
  border-left: 3px solid var(--accent);
}
.processNote h3 {
  font-size: 1.2rem;
  margin: 12px 0 15px;
}
.processNote p {
  color: #5d6059;
  font-size: 0.82rem;
  line-height: 1.7;
}

@media (max-width: 1000px) {
  .main {
    padding: 32px 24px 55px;
  }
  .siteHeader {
    padding-inline: 24px;
  }
  .footer {
    margin-inline: 24px;
  }
  .mainNav {
    gap: 18px;
  }
  .userEmail {
    display: none;
  }
  .hero {
    grid-template-columns: 1fr minmax(350px, 0.9fr);
    gap: 35px;
  }
  .sampleReport {
    padding: 0;
  }
  .setupGrid {
    grid-template-columns: 1fr;
  }
  .setupGrid > .panel {
    max-width: 850px;
    width: 100%;
  }
  .photoGrid {
    grid-template-columns: 1fr 1fr;
  }
  .inspectionLayout {
    grid-template-columns: 170px minmax(0, 1fr);
    gap: 18px;
  }
  .pageHeading {
    align-items: flex-start;
  }
  .pageHeading > .actions {
    justify-content: flex-end;
  }
  .inspectionHeader {
    gap: 20px;
  }
  .progressBlock {
    width: 45%;
  }
}

@media (max-width: 700px) {
  .main {
    padding: 27px 17px 45px;
  }
  .siteHeader {
    padding: 15px 17px;
    min-height: 73px;
    gap: 12px;
    flex-wrap: wrap;
  }
  .brand {
    font-size: 1rem;
  }
  .mainNav {
    gap: 14px;
    font-size: 0.78rem;
  }
  .demoTag {
    display: none;
  }
  .mainNav .textButton {
    font-size: 0.75rem;
  }
  .brandMark {
    height: 32px;
    width: 32px;
    border-radius: 0;
  }
  .footer {
    margin-inline: 17px;
    display: block;
    padding-block: 20px;
  }
  .footer span {
    display: block;
  }
  .footer span + span {
    margin-top: 5px;
  }
  .pageHeading {
    display: block;
    margin-bottom: 23px;
  }
  .pageHeading > .actions {
    justify-content: flex-start;
    margin-top: 21px;
  }
  .hero {
    grid-template-columns: 1fr;
    padding: 30px 0 55px;
    gap: 42px;
  }
  .hero h1 {
    font-size: clamp(2.8rem, 13vw, 4.3rem);
  }
  .heroDescription {
    max-width: 100%;
  }
  .sampleReport {
    max-width: 620px;
    width: calc(100% - 10px);
    padding: 0;
  }
  .sampleVisit {
    grid-template-columns: 120px 1fr;
  }
  .sampleVisit .photoReference {
    grid-column: 2;
  }
  .howSection {
    grid-template-columns: 1fr;
    gap: 28px;
  }
  .howHeading h2 {
    max-width: 520px;
  }
  .workflow {
    grid-template-columns: 1fr;
    gap: 30px;
  }
  .toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 17px;
  }
  .tabs {
    align-self: flex-start;
  }
  .search {
    width: 100%;
  }
  .recordGrid,
  .inspectionGrid,
  .reviewGrid {
    grid-template-columns: 1fr;
    gap: 17px;
  }
  .recordCard {
    padding: 20px 0;
    grid-template-columns: 100px minmax(0, 1fr);
    column-gap: 18px;
  }
  .panel {
    padding: 22px;
    margin-bottom: 20px;
  }
  .comparisonCallout {
    display: block;
    padding: 24px;
  }
  .comparisonCallout > a {
    margin-top: 20px;
  }
  .reportRow {
    align-items: flex-start;
  }
  .reportRow > span:last-child {
    text-align: right;
    max-width: 44%;
  }
  .recordSettings {
    align-items: flex-start;
    flex-direction: column;
    gap: 15px;
  }
  .inspectionHeader {
    display: block;
    padding: 20px;
  }
  .progressBlock {
    width: 100%;
  }
  .dateForm {
    margin-top: 20px;
  }
  .inspectionLayout {
    display: block;
  }
  .roomNav {
    position: static;
    margin-bottom: 24px;
  }
  .roomNav h2 {
    margin-left: 0;
  }
  .roomNav nav {
    display: flex;
    overflow-x: auto;
    padding-bottom: 5px;
    gap: 7px;
  }
  .roomNav nav button {
    width: auto;
    flex-shrink: 0;
    gap: 13px;
    border-color: var(--line);
    padding: 10px 12px;
    background: white;
  }
  .roomNav > a {
    margin: 13px 0;
  }
  .observationCard {
    padding: 20px;
  }
  .observationCard > .sectionHeader {
    align-items: flex-start;
  }
  .photoGrid {
    grid-template-columns: 1fr 1fr;
  }
  .nextRoom {
    text-align: left;
  }
  .comparisonColumns {
    grid-template-columns: 1fr;
  }
  .comparisonColumns .observationColumn + .observationColumn {
    border-left: 0;
    border-top: 1px solid var(--line);
  }
  .reportItemHeading {
    display: block;
    padding: 13px 18px;
  }
  .comparisonLabel {
    display: block;
    text-align: left;
    margin-top: 7px;
  }
  .observationColumn {
    padding: 18px;
  }
  .reportPhotos .photoButton {
    height: 145px;
  }
  .reportSummary {
    grid-template-columns: 1fr;
    gap: 13px;
  }
  .summaryCard {
    grid-template-columns: 1fr;
    gap: 14px;
  }
  .summaryCard dl {
    grid-column: 1;
    grid-row: auto;
  }
  .reportFilters {
    gap: 12px;
  }
  .reportFilters .field {
    width: calc(50% - 6px);
  }
  .sharePanel {
    padding: 22px;
  }
  .sharePanel .sectionHeader {
    flex-direction: column;
    align-items: flex-start;
  }
  .authCard {
    margin: 5px auto 30px;
    padding: 26px;
  }
  .modal {
    padding: 24px;
  }
  .formGrid {
    gap: 0 14px;
  }
  .detailList div {
    grid-template-columns: 115px 1fr;
    gap: 12px;
  }
}

@media (max-width: 380px) {
  .mainNav > a:first-of-type {
    display: none;
  }
  .conditionOptions {
    grid-template-columns: 1fr;
  }
  .checkGrid {
    grid-template-columns: 1fr;
  }
  .samplePair {
    gap: 0;
  }
  .sampleReport {
    padding: 0;
  }
  .sampleHeader,
  .sampleFooter {
    align-items: flex-start;
    flex-direction: column;
    gap: 5px;
  }
  .sampleVisit {
    grid-template-columns: 1fr;
    gap: 7px;
  }
  .sampleVisit .photoReference {
    grid-column: 1;
  }
  .recordCard {
    grid-template-columns: 1fr;
  }
  .recordCard > .sectionHeader,
  .recordCard > h2,
  .recordCard > p,
  .recordCard > .cardBottom,
  .recordCard > button {
    grid-column: 1;
  }
  .recordCard > .sectionHeader {
    grid-row: auto;
    margin-bottom: 12px;
  }
}
```

`vite-env.d.ts`:

```ts
/// <reference types="vite/client" />
```

## 첫 화면 확인과 Git 작업

기준 커밋의 `global.css` 첫 줄은 `print.css`를 가져오지만, 그 파일은 14회차에서야 추가된다. 파일이 없으면 화면을 실행할 수 없으므로, **11~13회차 화면 확인용으로만** 프로젝트 루트에서 빈 `apps/web/src/styles/print.css`를 만들고 그대로 둔다. 이 임시 파일은 11~13회차 커밋에 넣지 않는다. 14회차에 실제 인쇄 스타일로 내용을 채운다.

Node.js 24, 설치된 의존성, 로컬 데모 모드를 전제로 프로젝트 루트에서 실행한다. `npm run dev`는 API와 Vite 개발 서버를 함께 시작한다.

```sh
touch apps/web/src/styles/print.css
npx tsc --noEmit -p apps/web/tsconfig.json
npm run dev
```

예상 결과는 타입 검사 종료 코드 0이고, 브라우저에서 `http://127.0.0.1:5173`이 열린다. 데스크톱에서 **Use Jordan** 버튼을 눌러 입력을 채운 뒤 **Sign in**을 누르고, `/stays`의 임시 안내 **You are signed in**이 보이는지 확인한다. 같은 탭에서 새로고침해도 로그인이 유지되는지, **Sign out** 뒤 `/login`으로 이동하는지, 틀린 비밀번호에 **The email or password is incorrect.**가 표시되는지도 확인한다. 데모 토큰의 서명 키는 API 서버가 시작될 때마다 바뀌므로, API 서버가 다시 시작되면 저장된 토큰이 무효가 되어 다시 로그인해야 한다. **Use Taylor**로 로그인하면 Jordan과 다른 계정으로 들어가지만, 아직 기록 목록 화면은 없다. 개발자 도구에서 폭 390px로 바꾸고 가로 넘침을 확인하며, Tab·Shift+Tab으로 입력·버튼의 초점 순서와 보이는 초점 표시를 확인한다. 이 화면 동작은 학생이 확인할 예상 결과이며, 작성자는 브라우저에서 실행하지 않았다.

| 기준 커밋                                            | 추가                                                                                                                                                                                                                                                                                                                                                             | 수정 | 삭제 |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ---- |
| `feat(web): add the public and authentication shell` | `apps/web/index.html`, `src/api/client.ts`, `src/auth/AuthProvider.tsx`, `src/components/Feedback.tsx`, `src/components/Modal.tsx`, `src/hooks/useUnsavedChanges.tsx`, `src/main.tsx`, `src/pages/AuthPage.tsx`, `src/pages/LandingPage.tsx`, `src/router.tsx`, `src/styles/App.module.css`, `src/styles/global.css`, `src/vite-env.d.ts` (모두 `apps/web` 아래) | 없음 | 없음 |

화면을 확인한 뒤 커밋한다. 메시지는 기준 커밋과 같은 `feat(web): add the public and authentication shell`이다. 임시 `print.css`는 아래 `git add` 목록에 넣지 않는다.

```sh
git add apps/web/index.html apps/web/src/api/client.ts apps/web/src/auth/AuthProvider.tsx apps/web/src/components/Feedback.tsx apps/web/src/components/Modal.tsx apps/web/src/hooks/useUnsavedChanges.tsx apps/web/src/main.tsx apps/web/src/pages/AuthPage.tsx apps/web/src/pages/LandingPage.tsx apps/web/src/router.tsx apps/web/src/styles/App.module.css apps/web/src/styles/global.css apps/web/src/vite-env.d.ts
git diff --cached --check
git commit -m "feat(web): add the public and authentication shell"
```

푸시는 화면 흐름을 마치는 14회차에 한다. 다음 회차에서는 `/stays`의 임시 화면을 기록 목록과 생성 폼으로 바꾼다.
