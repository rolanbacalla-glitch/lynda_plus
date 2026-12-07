import React, { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ResearchProvider } from './contexts/ResearchContext';
import { useAuth } from './hooks/useAuth';
import ErrorBoundary from './components/ErrorBoundary';
import App from './App';
import DashboardLayout from './layouts/DashboardLayout';
import Login from './views/Login';
import PublicStudyRunner from './views/PublicStudyRunner';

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
  const { currentUser, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--sys-surface-canvas)]">
        <div className="w-8 h-8 border-2 border-[var(--sys-outline)] border-t-[var(--sys-primary)] rounded-full animate-spin" />
      </div>
    );
  }
  if (!currentUser) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const AppRouter: React.FC = () => {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <ResearchProvider>
            <Router basename={import.meta.env.BASE_URL}>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<App />} />
                  <Route path="/login" element={<Login />} />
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
                    <Route path="projects/:projectId/insights" element={<ProjectInsights />} />
                    <Route path="projects/:projectId/session" element={<AgenticSession />} />
                    <Route path="projects/:projectId/record" element={<ParticipantRecording />} />
                    <Route path="create" element={<ProjectCreationWizard />} />
                    <Route path="preview" element={<StudyPreview />} />
                    <Route path="panel" element={<ParticipantPanel />} />
                    <Route path="drive" element={<DriveVault />} />
                    <Route path="integrations" element={<IntegrationsHub />} />
                    <Route path="recruitment" element={<RecruitingCampaigns />} />
                    <Route path="inbox" element={<Inbox />} />
                    <Route path="sessions" element={<Sessions />} />
                    <Route path="tasks" element={<Tasks />} />
                    <Route path="settings/team" element={<TeamSettings />} />
                    <Route path="admin" element={<AdminConsole />} />
                  </Route>
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </Router>
          </ResearchProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default AppRouter;
