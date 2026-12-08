import { Suspense, lazy } from "react";
import { HashRouter as Router, Routes, Route, useMatch } from "react-router-dom";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { LanguageProvider } from "@/i18n";
import { useWriterLock } from "@/hooks/useWriterLock";
import { LoadingOverlay } from "@/components/common/LoadingOverlay";
import { ToastContainer } from "@/components/common/toast";

// 页面按需加载：主包只保留框架与状态层，赛事工作区等大页面单独成块。
const EntryPage = lazy(() => import("@/pages/EntryPage"));
const MultiStageSetup = lazy(() => import("@/pages/MultiStageSetup"));
const Home = lazy(() => import("@/pages/Home"));
const ShortcutsPage = lazy(() => import("@/pages/ShortcutsPage").then(module => ({ default: module.ShortcutsPage })));

function AppNotices() {
  const workspace = useMatch('/workspace');
  return (
    <div className={workspace ? 'workspace-notices' : undefined}>
      <LoadingOverlay />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  useWriterLock();

  return (
    <ErrorBoundary>
      <LanguageProvider>
        <Router>
          <AppNotices />
          <Suspense fallback={<div className="min-h-screen" />}>
            <Routes>
              <Route path="/" element={<EntryPage />} />
              <Route path="/multi-stage" element={<MultiStageSetup />} />
              <Route path="/workspace" element={<Home />} />
              <Route path="/shortcuts" element={<ShortcutsPage />} />
            </Routes>
          </Suspense>
        </Router>
      </LanguageProvider>
    </ErrorBoundary>
  );
}