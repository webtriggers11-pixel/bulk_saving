import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminDashboardPage } from './features/admin/AdminDashboardPage';
import { AdminNewRoundPage } from './features/admin/AdminNewRoundPage';
import { AdminRoundDetailPage } from './features/admin/AdminRoundDetailPage';
import { AdminRoute } from './features/admin/AdminRoute';
import { AdminLoginPage } from './features/auth/AdminLoginPage';
import { AdminReportsPage } from './features/admin/AdminReportsPage';
import { AdminRequestsPage } from './features/admin/AdminRequestsPage';
import { AdminRoundsPage } from './features/admin/AdminRoundsPage';
import { AdminServicesPage } from './features/admin/AdminServicesPage';
import { AdminVendorsPage } from './features/admin/AdminVendorsPage';
import { AdminSocietiesPage } from './features/admin/AdminSocietiesPage';
import { AdminSocietyDetailPage } from './features/admin/AdminSocietyDetailPage';
import { AdminUsersPage } from './features/admin/AdminUsersPage';
import { AdminUserDetailPage } from './features/admin/AdminUserDetailPage';
import { AdminWaitlistPage } from './features/admin/AdminWaitlistPage';
import { OnboardingPage } from './features/auth/OnboardingPage';
import { AnonymousRoute, ProtectedRoute } from './features/auth/ProtectedRoute';
import { ServicesPage } from './features/catalog/ServicesPage';
import { HomePage } from './features/home/HomePage';
import { NotificationsPage } from './features/notifications/NotificationsPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { MyRequestsPage } from './features/requests/MyRequestsPage';
import { RoundsPage } from './features/rounds/RoundsPage';
import { AppShell } from './features/shell/AppShell';
import { InstallToast } from './features/shell/InstallToast';

export default function App() {
  return (
    <>
      {/* FEAT-042: the install ask, on every route, each time the app is opened (here, not in
          main.tsx, so the route tests can see it: V2 P3-4). */}
      <InstallToast />
      <Routes>
      <Route
        path="/onboard"
        element={
          <AnonymousRoute>
            <OnboardingPage />
          </AnonymousRoute>
        }
      />
      {/* Resident routes carry the app shell: tab bar, offline + update strips
          (FEAT-008). /onboard and /admin/* deliberately stay outside it. */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppShell>
              <HomePage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/services"
        element={
          <ProtectedRoute>
            <AppShell>
              <ServicesPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/rounds"
        element={
          <ProtectedRoute>
            <AppShell>
              <RoundsPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/my-requests"
        element={
          <ProtectedRoute>
            <AppShell>
              <MyRequestsPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/notifications"
        element={
          <ProtectedRoute>
            <AppShell>
              <NotificationsPage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <AppShell>
              <ProfilePage />
            </AppShell>
          </ProtectedRoute>
        }
      />
      {/* The admin door is public and sits OUTSIDE AdminRoute — a guard that redirects
          the signed-out to this page cannot also be the thing guarding it. */}
      <Route
        path="/admin/login"
        element={
          <AnonymousRoute to="/admin">
            <AdminLoginPage />
          </AnonymousRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminDashboardPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/requests"
        element={
          <AdminRoute>
            <AdminRequestsPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/rounds"
        element={
          <AdminRoute>
            <AdminRoundsPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/reports"
        element={
          <AdminRoute>
            <AdminReportsPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/rounds/new"
        element={
          <AdminRoute>
            <AdminNewRoundPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/rounds/:id"
        element={
          <AdminRoute>
            <AdminRoundDetailPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/services"
        element={
          <AdminRoute>
            <AdminServicesPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/vendors"
        element={
          <AdminRoute>
            <AdminVendorsPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/waitlist"
        element={
          <AdminRoute>
            <AdminWaitlistPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/societies"
        element={
          <AdminRoute>
            <AdminSocietiesPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/societies/:id"
        element={
          <AdminRoute>
            <AdminSocietyDetailPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <AdminRoute>
            <AdminUsersPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/users/:id"
        element={
          <AdminRoute>
            <AdminUserDetailPage />
          </AdminRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
