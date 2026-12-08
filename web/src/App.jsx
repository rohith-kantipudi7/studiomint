import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { trackPage } from './lib/analytics.js';
import { STATIC_HOST } from './lib/hosting.js';

const Site = lazy(() => import('./site/Site.jsx'));
const StudioRoute = lazy(() => import('./studio/StudioRoute.jsx'));
const TeamApp = lazy(() => import('./team/TeamApp.jsx'));

function Loading() {
  return <div className="route-loading" role="status"><span className="brand-mark" aria-hidden="true" /> Preparing the room…</div>;
}

function TeamUnavailable() {
  return (
    <main className="route-loading">
      <h1>The team workspace is unavailable here.</h1>
      <p>You can still create and save designs in this browser.</p>
      <Link to="/studio">Open the design studio</Link>
      <Link to="/">Back to Studio Mint</Link>
    </main>
  );
}

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { trackPage(pathname); }, [pathname]);
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<Site />} />
        <Route path="/studio" element={<StudioRoute />} />
        <Route path="/team/*" element={STATIC_HOST ? <TeamUnavailable /> : <TeamApp />} />
        <Route path="*" element={<Site />} />
      </Routes>
    </Suspense>
  );
}
