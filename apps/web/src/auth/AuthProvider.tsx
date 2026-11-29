import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { SupabaseClient } from '@supabase/supabase-js';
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
const sessionKey = `rental-record-demo-session`;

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
                            updateUser ({ id: session.user.id, email: session.user.email ?? '' });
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
                const {error: authError } = await client.current.auth.signOut();
                if (authError) throw authError;
            }
            demoToken.current = null;
            sessionStorage.removeItem(sessionKey);
            updateUser(null);
            setExpired(false);
            queryClient.clear();
            return true;
        }   finally {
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
            {expired && <SessionDialog email ={user?.email ?? ''} signIn={signIn} />}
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
                <input type="email" value={email} readOnly autoComplete='username'/> 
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
                {busy ? 'Signing in...': 'Sign in'}
            </button>
            </form>      
        </Modal>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('AuthProvider is missing.')
        return context;
}