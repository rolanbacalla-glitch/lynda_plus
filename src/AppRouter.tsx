import React, { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { ResearchProvider, useResearch } from './contexts/ResearchContext';
import { useAuth } from './hooks/useAuth';
import ErrorBoundary from './components/ErrorBoundary';
import OfflineIndicator from './components/OfflineIndicator';
import App from './App';
import DashboardLayout from './layouts/DashboardLayout';
import Login from './views/Login';
import PublicStudyRunner from './views/PublicStudyRunner';

const AuthAction = lazy(() => import('./views/AuthAction'));
const ProjectList = lazy(() => import('./views/ProjectList'));
const ProjectCreationWizard = lazy(() => import('./views/ProjectCreationWizard'));
const ParticipantPanel = lazy(() => import('./views/ParticipantPanel'));
const ProjectInsights = lazy(() => import('./views/ProjectInsights'));
const ParticipantRecording = lazy(() => import('./views/ParticipantRecording'));
const Inbox = lazy(() => import('./views/Inbox'));
const Sessions = lazy(() => import('./views/Sessions'));
const Tasks = lazy(() => import('./views/Tasks'));
const StudyPreview = lazy(() => import('./views/StudyPreview'));
const TeamSettings = lazy(() => import('./views/TeamSettings'));
const AgenticSession = lazy(() => import('./views/AgenticSession'));
const RecruitingCampaigns = lazy(() => import('./views/RecruitingCampaigns'));
const DriveVault = lazy(() => import('./views/DriveVault'));
const IntegrationsHub = lazy(() => import('./views/IntegrationsHub'));
const AdminConsole = lazy(() => import('./views/AdminConsole'));
const SyntheticLab = lazy(() => import('./views/SyntheticLab'));
const HowToGuide = lazy(() => import('./views/HowToGuide'));

const RouteFallback: React.FC = () => (
  <div
    role="status"
    aria-label="Loading view"
    className="min-h-[50vh] flex items-center justify-center bg-[var(--sys-surface-canvas)]"
  >
    <div className="w-8 h-8 border-2 border-[var(--sys-outline)] border-t-[var(--sys-primary)] rounded-full animate-spin" />
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, isDemoMode, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--sys-surface-canvas)]">
        <div className="w-8 h-8 border-2 border-[var(--sys-outline)] border-t-[var(--sys-primary)] rounded-full animate-spin" />
      </div>
    );
  }
  if (!currentUser) return <Navigate to="/login" replace />;
  if (!isDemoMode && !currentUser.emailVerified) {
    return <Navigate to="/login?verify=pending" replace />;
  }
  return <>{children}</>;
};

const DemoLifecycleGuard: React.FC = () => {
  const { isDemoMode, logout } = useAuth();
  const { resetDemoWorkspace } = useResearch();
  const { setTheme } = useTheme();
  const location = useLocation();
  const wasInsideDashboardInDemoRef = useRef(false);

  useEffect(() => {
    const inDashboard = location.pathname.startsWith('/dashboard');
    const inPublicStudyPreview = location.pathname.startsWith('/s/');

    if (!isDemoMode) {
      wasInsideDashboardInDemoRef.current = false;
      return;
    }

    if (inDashboard) {
      wasInsideDashboardInDemoRef.current = true;
      return;
    }

    if (wasInsideDashboardInDemoRef.current && !inPublicStudyPreview) {
      wasInsideDashboardInDemoRef.current = false;
      const preDemoTheme = window.sessionStorage.getItem('lyndaplus_pre_demo_theme');
      window.sessionStorage.removeItem('lyndaplus_pre_demo_theme');
      setTheme(preDemoTheme === 'dark' ? 'dark' : 'light');
      resetDemoWorkspace();
      void logout();
    }
  }, [isDemoMode, location.pathname, logout, resetDemoWorkspace, setTheme]);

  return null;
};

const AppRouter: React.FC = () => {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <ResearchProvider>
            <Router basename={import.meta.env.BASE_URL}>
              <DemoLifecycleGuard />
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<App />} />
                  <Route path="/guide" element={<HowToGuide />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/auth/action" element={<AuthAction />} />
                  <Route path="/s/:studyId" element={<PublicStudyRunner />} />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <DashboardLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<ProjectList />} />
                    <Route path="projects" element={<ProjectList />} />
                    <Route path="projects/new" element={<Navigate to="/dashboard/create" replace />} />
                    <Route path="projects/:projectId/insights" element={<ProjectInsights />} />
                    <Route path="projects/:projectId/session" element={<AgenticSession />} />
                    <Route path="projects/:projectId/record" element={<ParticipantRecording />} />
                    <Route path="create" element={<ProjectCreationWizard />} />
                    <Route path="preview" element={<StudyPreview />} />
                    <Route path="panel" element={<ParticipantPanel />} />
                    <Route path="synthetic-lab" element={<SyntheticLab />} />
                    <Route path="drive" element={<DriveVault />} />
                    <Route path="integrations" element={<IntegrationsHub />} />
                    <Route path="recruitment" element={<RecruitingCampaigns />} />
                    <Route path="inbox" element={<Inbox />} />
                    <Route path="sessions" element={<Sessions />} />
                    <Route path="tasks" element={<Tasks />} />
                    <Route path="settings" element={<TeamSettings />} />
                    <Route path="settings/team" element={<TeamSettings />} />
                    <Route path="guide" element={<HowToGuide />} />
                    <Route path="admin" element={<AdminConsole />} />
                  </Route>
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </Router>
            <OfflineIndicator />
          </ResearchProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default AppRouter;
