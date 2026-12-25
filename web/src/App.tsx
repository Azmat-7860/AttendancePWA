import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './features/auth/AuthContext';
import { useAuth } from './features/auth/useAuth';
import { LoginScreen } from './features/auth/LoginScreen';
import { AppLayout } from './components/layout/AppLayout';
import { InitialLoadGate } from './components/layout/InitialLoadGate';
import { AttendanceScreen } from './features/attendance/AttendanceScreen';
import { AttendanceHistoryScreen } from './features/attendance/AttendanceHistoryScreen';
import { WorkersScreen } from './features/workers/WorkersScreen';
import { AdvancesScreen } from './features/advances/AdvancesScreen';
import { PayrollScreen } from './features/payroll/PayrollScreen';
import { PaymentsScreen } from './features/payments/PaymentsScreen';
import { ReportsScreen } from './features/reports/ReportsScreen';
import { SitesScreen } from './features/sites/SitesScreen';
import { UserManagementScreen } from './features/user/UserManagementScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { SyncDiagnosticsScreen } from './features/sync/SyncDiagnosticsScreen';
import { ReloadPrompt } from './components/common/ReloadPrompt';

const ProtectedRoutes: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-steel-900 flex items-center justify-center text-white text-sm">
        <div className="animate-spin w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full mr-3"></div>
        <span>Loading session...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <InitialLoadGate>
      <AppLayout />
    </InitialLoadGate>
  );
};

const AuthRoute: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return null;
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <LoginScreen />;
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthRoute />} />
          <Route element={<ProtectedRoutes />}>
            <Route path="/" element={<AttendanceScreen />} />
            <Route path="/attendance" element={<AttendanceScreen />} />
            <Route path="/attendance/history" element={<AttendanceHistoryScreen />} />
            <Route path="/attendance/history/:workerId" element={<AttendanceHistoryScreen />} />
            <Route path="/history" element={<AttendanceHistoryScreen />} />
            <Route path="/workers" element={<WorkersScreen />} />
            <Route path="/payroll" element={<PayrollScreen />} />
            <Route path="/reports" element={<ReportsScreen />} />
            <Route path="/payments" element={<PaymentsScreen />} />
            <Route path="/payments/:workerId" element={<PaymentsScreen />} />
            <Route path="/advances" element={<AdvancesScreen />} />
            <Route path="/advances/:workerId" element={<AdvancesScreen />} />
            <Route path="/sites" element={<SitesScreen />} />
            <Route path="/team" element={<UserManagementScreen />} />
            <Route path="/settings" element={<SettingsScreen />} />
            <Route path="/diagnostics" element={<SyncDiagnosticsScreen />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <ReloadPrompt />
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
