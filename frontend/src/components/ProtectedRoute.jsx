import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { PageLoader } from './Skeletons.jsx';

export function ProtectedRoute({ allowedRoles, requiredPermission = null, children }) {
  const { firebaseUser, userRecord, needsOnboarding, loading, hasAdminPermission } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageLoader label="Verifying your MediNest session..." />;
  }

  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (needsOnboarding) {
    return <Navigate to="/register" replace />;
  }

  if (!userRecord || !allowedRoles.includes(userRecord.role)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="card-surface p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-red-50 text-danger">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-ink">Permission Denied</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Your account role ({userRecord?.role || 'unassigned'}) is not authorized to open this panel.
          </p>
        </div>
      </div>
    );
  }

  if (requiredPermission && userRecord.role === 'admin' && !hasAdminPermission(requiredPermission)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="card-surface p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-ink">Module Restricted</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Your Admin account does not include the &quot;{requiredPermission}&quot; permission.
          </p>
        </div>
      </div>
    );
  }

  return children;
}
