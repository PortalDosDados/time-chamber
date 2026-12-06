import { Suspense, lazy } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { LoadingState } from "@/components/LoadingState";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { LoginPage } from "@/pages/LoginPage";

const AdminLayout = lazy(() =>
  import("@/pages/admin/AdminLayout").then((m) => ({ default: m.AdminLayout })),
);
const AdminDashboardPage = lazy(() =>
  import("@/pages/admin/AdminDashboardPage").then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminAxesPage = lazy(() =>
  import("@/pages/admin/AdminAxesPage").then((m) => ({ default: m.AdminAxesPage })),
);
const AdminAxisDetailPage = lazy(() =>
  import("@/pages/admin/AdminAxisDetailPage").then((m) => ({ default: m.AdminAxisDetailPage })),
);
const AdminStudentsPage = lazy(() =>
  import("@/pages/admin/AdminStudentsPage").then((m) => ({ default: m.AdminStudentsPage })),
);
const AdminQuestionsPage = lazy(() =>
  import("@/pages/admin/AdminQuestionsPage").then((m) => ({ default: m.AdminQuestionsPage })),
);
const AdminActivitiesPage = lazy(() =>
  import("@/pages/admin/AdminActivitiesPage").then((m) => ({ default: m.AdminActivitiesPage })),
);
const AdminReportsPage = lazy(() =>
  import("@/pages/admin/AdminReportsPage").then((m) => ({ default: m.AdminReportsPage })),
);

const StudentLayout = lazy(() =>
  import("@/pages/aluno/StudentLayout").then((m) => ({ default: m.StudentLayout })),
);
const StudentDashboardPage = lazy(() =>
  import("@/pages/aluno/StudentDashboardPage").then((m) => ({ default: m.StudentDashboardPage })),
);
const StudentAxisPage = lazy(() =>
  import("@/pages/aluno/StudentAxisPage").then((m) => ({ default: m.StudentAxisPage })),
);
const StudentActivityPage = lazy(() =>
  import("@/pages/aluno/StudentActivityPage").then((m) => ({ default: m.StudentActivityPage })),
);
const StudentDiagnosticsPage = lazy(() =>
  import("@/pages/aluno/StudentDiagnosticsPage").then((m) => ({
    default: m.StudentDiagnosticsPage,
  })),
);
const StudentReviewPage = lazy(() =>
  import("@/pages/aluno/StudentReviewPage").then((m) => ({ default: m.StudentReviewPage })),
);
const StudentProfilePage = lazy(() =>
  import("@/pages/aluno/StudentProfilePage").then((m) => ({ default: m.StudentProfilePage })),
);

function RootRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoadingState message="Carregando Sala do Templo..." />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={user.role === "ADMIN" ? "/admin" : "/aluno"} replace />;
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <HashRouter>
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-slate-50">
                <LoadingState message="Carregando módulo..." />
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<LoginPage />} />

              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRole="ADMIN">
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminDashboardPage />} />
                <Route path="eixos" element={<AdminAxesPage />} />
                <Route path="eixos/:axisId" element={<AdminAxisDetailPage />} />
                <Route path="alunos" element={<AdminStudentsPage />} />
                <Route path="questoes" element={<AdminQuestionsPage />} />
                <Route path="atividades" element={<AdminActivitiesPage />} />
                <Route path="relatorios" element={<AdminReportsPage />} />
              </Route>

              <Route
                path="/aluno"
                element={
                  <ProtectedRoute allowedRole="STUDENT">
                    <StudentLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<StudentDashboardPage />} />
                <Route path="eixos/:axisId" element={<StudentAxisPage />} />
                <Route path="eixos/:axisId/revisao" element={<StudentReviewPage />} />
                <Route path="atividades/:activityId" element={<StudentActivityPage />} />
                <Route path="tentativas/:attemptId" element={<StudentActivityPage />} />
                <Route path="desempenho" element={<StudentDiagnosticsPage />} />
                <Route path="perfil" element={<StudentProfilePage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </HashRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
