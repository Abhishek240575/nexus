import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider }        from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useAuthStore }  from '@/stores/auth.store';
import { useEffect }     from 'react';
import { initPushNotifications } from '@/services/notifications.service';
// import NexusAI from './pages/NexusAI';

// Layouts
import AppLayout   from '@/components/layout/AppLayout';
import AuthLayout  from '@/components/layout/AuthLayout';

// Pages — lazy loaded
import { lazy, Suspense } from 'react';
const Home          = lazy(() => import('@/pages/Home'));
const Orgs          = lazy(() => import('@/pages/Orgs'));
const OrgPage       = lazy(() => import('@/pages/OrgPage'));
const Explore       = lazy(() => import('@/pages/Explore'));
const NexusAI       = lazy(() => import('@/pages/NexusAI'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const Messages      = lazy(() => import('@/pages/Messages'));
const Profile       = lazy(() => import('@/pages/Profile'));
const PostDetail    = lazy(() => import('@/pages/PostDetail'));
const Communities   = lazy(() => import('@/pages/Communities'));
const Spaces        = lazy(() => import('@/pages/Spaces'));
const Debates       = lazy(() => import('@/pages/Debates'));
const Trending      = lazy(() => import('@/pages/Trending'));
const Hashtag       = lazy(() => import('@/pages/Hashtag'));
const CommunityMod       = lazy(() => import('@/pages/CommunityMod'));
const Lists              = lazy(() => import('@/pages/Lists'));
const FollowList         = lazy(() => import('@/pages/FollowList'));
const Pricing            = lazy(() => import('@/pages/Pricing'));
const Earnings           = lazy(() => import('@/pages/Earnings'));
const Compliance         = lazy(() => import('@/pages/Compliance'));
const Legal              = lazy(() => import('@/pages/Legal'));
const TermsOfService     = lazy(() => import('@/pages/Legal').then(m => ({ default: m.TermsOfService })));
const OAuthCallback      = lazy(() => import('@/pages/auth/OAuthCallback'));
const Onboarding         = lazy(() => import('@/pages/Onboarding'));
const Analytics          = lazy(() => import('@/pages/Analytics'));
const Reputation         = lazy(() => import('@/pages/Reputation'));
const Events             = lazy(() => import('@/pages/Events'));
const CommunityPoints    = lazy(() => import('@/pages/CommunityPoints'));
const PrivacyCenter      = lazy(() => import('@/pages/PrivacyCenter'));
import CookieBanner      from '@/components/common/CookieBanner';
const PrivacyPolicy      = lazy(() => import('@/pages/Legal').then(m => ({ default: m.PrivacyPolicy })));
const GrievanceOfficer   = lazy(() => import('@/pages/Legal').then(m => ({ default: m.GrievanceOfficer })));
const ChildSafety        = lazy(() => import('@/pages/ChildSafety'));
const CommunityGuidelines = lazy(() => import('@/pages/Legal').then(m => ({ default: m.CommunityGuidelines })));
const Bookmarks    = lazy(() => import('@/pages/Bookmarks'));
const Settings      = lazy(() => import('@/pages/Settings'));
const ModerationPanel = lazy(() => import('@/pages/ModerationPanel'));
const GrowthDashboard = lazy(() => import('@/pages/GrowthDashboard'));
const AiCosts = lazy(() => import('@/pages/AiCosts'));
const AdminVerification = lazy(() => import('@/pages/AdminVerification'));
const Login         = lazy(() => import('@/pages/auth/Login'));
const Register      = lazy(() => import('@/pages/auth/Register'));
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'));
const ResetPassword  = lazy(() => import('@/pages/auth/ResetPassword'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime:        1000 * 60,
      retry:            1,
      refetchOnWindowFocus: false,
    },
  },
});

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const isAuth = useAuthStore((s) => s.isAuth);
  return isAuth ? <>{children}</> : <Navigate to="/login" replace />;
};

const GuestRoute = ({ children }: { children: React.ReactNode }) => {
  const isAuth = useAuthStore((s) => s.isAuth);
  return !isAuth ? <>{children}</> : <Navigate to="/" replace />;
};

export default function App() {
  const { isAuth } = useAuthStore();

  useEffect(() => {
    if (isAuth) {
      initPushNotifications().catch(() => {});
    }
  }, [isAuth]);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<div className="flex items-center justify-center h-screen"><div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" /></div>}>
          <Routes>
            {/* Auth routes */}
            <Route element={<AuthLayout />}>
              <Route path="/login"           element={<GuestRoute><Login /></GuestRoute>} />
              <Route path="/register"        element={<GuestRoute><Register /></GuestRoute>} />
              <Route path="/forgot-password" element={<GuestRoute><ForgotPassword /></GuestRoute>} />
              <Route path="/reset-password"  element={<GuestRoute><ResetPassword /></GuestRoute>} />            </Route>

            {/* App routes */}
            <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
              <Route index                         element={<Home />} />
              <Route path="/explore"               element={<Explore />} />
              <Route path="/hashtag/:tag"          element={<Hashtag />} />
              <Route path="/ai"                    element={<NexusAI />} />
              <Route path="/notifications"         element={<Notifications />} />
              <Route path="/messages"              element={<Messages />} />
              <Route path="/messages/new/:handle"  element={<Messages />} />
              <Route path="/messages/:id"          element={<Messages />} />
              <Route path="/bookmarks"             element={<Bookmarks />} />
              <Route path="/lists"                 element={<Lists />} />
              <Route path="/lists/:id"             element={<Lists />} />
              <Route path="/premium"               element={<Pricing />} />
              <Route path="/earnings"              element={<Earnings />} />
              <Route path="/compliance"            element={<Compliance />} />
              <Route path="/communities"           element={<Communities />} />
              <Route path="/communities/:slug"     element={<Communities />} />
              <Route path="/communities/:slug/mod" element={<CommunityMod />} />
              <Route path="/communities/:slug/points" element={<CommunityPoints />} />
              <Route path="/spaces"                element={<Spaces />} />
              <Route path="/spaces/:id"            element={<Spaces />} />
              <Route path="/debates"               element={<Debates />} />
              <Route path="/debates/:id"           element={<Debates />} />
              <Route path="/analytics"             element={<Analytics />} />
              <Route path="/reputation"            element={<Reputation />} />
              <Route path="/events"                element={<Events />} />
              <Route path="/events/:id"            element={<Events />} />
              <Route path="/trending"              element={<Trending />} />
              <Route path="/moderation"            element={<ModerationPanel />} />
              <Route path="/settings"              element={<Settings />} />
              <Route path="/privacy-center"        element={<PrivacyCenter />} />
              <Route path="/admin/verification"    element={<AdminVerification />} />

              <Route path="/orgs"                   element={<Orgs />} />
              <Route path="/org/:handle"            element={<OrgPage />} />
              <Route path="/:handle/following"      element={<FollowList />} />
              <Route path="/:handle/followers"      element={<FollowList />} />
              <Route path="/:handle"               element={<Profile />} />
              <Route path="/:handle/post/:id"      element={<PostDetail />} />
            </Route>

            <Route path="/legal"       element={<Legal />} />
            <Route path="/terms"       element={<TermsOfService />} />
            <Route path="/privacy"     element={<PrivacyPolicy />} />
            <Route path="/grievance"   element={<GrievanceOfficer />} />
            <Route path="/guidelines"     element={<CommunityGuidelines />} />
            <Route path="/child-safety"   element={<ChildSafety />} />
            <Route path="*" element={<Navigate to="/" replace />} />

            {/* Standalone — no layout */}
            <Route path="/oauth-callback" element={<OAuthCallback />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/admin/growth" element={<ProtectedRoute><GrowthDashboard /></ProtectedRoute>} />
            <Route path="/admin/ai-costs" element={<ProtectedRoute><AiCosts /></ProtectedRoute>} />
          </Routes>
        </Suspense>
        <CookieBanner />
      </BrowserRouter>
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}
