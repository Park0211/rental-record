import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { errorMessage } from '../api/client';
import { ErrorPanel, Loading } from '../components/Feedback';
import s from '../styles/App.module.css';

export function AuthPage({ mode }: { mode: 'login' | 'signup' | 'forgot' | 'reset' }){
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
    if (!auth.ready) return <Loading />
    if (auth.error)
        return <ErrorPanel error={new Error(auth.error)} retry={() => window.location.reload()} />;
    if (auth.config?.authMode === 'demo' && mode !== 'login')
        return (
            <section className={s.authCard}>
                <h1>Email account</h1>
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
                navigate(from?.startsWith('/') && !from.startsWith('//') ? from: '/stays', {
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
                   ?  'Sign in to open your records.'
                   : mode === 'signup'
                      ? 'Keep your records in one place.'
                      : mode === 'forgot'
                        ? 'We will send a link to your email address.'
                        : 'Use at least 8 characters'}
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
                    <p className={s.error} role='alert'>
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
                      ? 'Please wait...'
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
                    <Link to="/forgot-password">Forgot password</Link>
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
        <Loading label="Completing sign-in..."/>
    );
}