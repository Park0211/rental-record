import {
    createBrowserRouter,
    Link,
    Navigate,
    NavLink,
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
  import { StaysPage, NewStayPage } from './pages/StaysPage';
  import { StayPage } from './pages/StayPage';
  import { SetupPage } from './pages/SetupPage';
  import { InspectionPage, ReviewPage } from './pages/InspectionPage';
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
                <>
                  <NavLink to="/stays">My records</NavLink>
                  <span className={s.userEmail}>{auth.user.email}</span>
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
              </>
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
  
  function RouteError() {
    const error = useRouteError();
    return (
      <main className={s.main}>
        <ErrorPanel error={error} />
        <p>
          <Link to="/stays">Return to your records</Link>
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
          children: [
            { path: '/stays', element: <StaysPage /> },
            { path: '/stays/new', element: <NewStayPage /> },
            { path: '/stays/:stayId', element: <StayPage /> },
            { path: '/stays/:stayId/setup', element: <SetupPage /> },
            { path: '/inspections/:inspectionId', element: <InspectionPage /> },
            { path: '/inspections/:inspectionId/review', element: <ReviewPage /> },
            ],
        },
        {
          path: '*',
          element: (
            <section className={s.empty}>
              <h1>Page not found</h1>
              <p>This address does not match a page.</p>
              <Link to="/stays">Go to your records</Link>
            </section>
          ),
        },
      ],
    },
  ]);
  