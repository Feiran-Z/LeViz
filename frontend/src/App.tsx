import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { RouteFallback } from './components/layout/RouteFallback';
import { StorageLifecycleBanner } from './components/layout/StorageLifecycleBanner';
import { OfflineBanner } from './components/layout/OfflineBanner';
import { UpdateBanner } from './components/layout/UpdateBanner';
import { Toasts } from './components/ui/Toasts';
import { useAutosave } from './hooks/useAutosave';
import { useServiceWorker } from './hooks/useServiceWorker';
import { useThemeEffect } from './hooks/useTheme';
import { LessonListPage } from './pages/LessonListPage';
import { NotFoundPage } from './pages/NotFoundPage';

const EditorPage = lazy(() =>
  import('./pages/EditorPage').then((module) => ({ default: module.EditorPage })),
);
const TeachPage = lazy(() =>
  import('./pages/TeachPage').then((module) => ({ default: module.TeachPage })),
);
const PrintMaterialsPage = lazy(() =>
  import('./pages/PrintMaterialsPage').then((module) => ({ default: module.PrintMaterialsPage })),
);

export default function App() {
  useThemeEffect();
  useAutosave();
  const { state: serviceWorker, reloadForUpdate } = useServiceWorker();

  return (
    <>
      <OfflineBanner />
      <UpdateBanner state={serviceWorker} onReload={reloadForUpdate} />
      <StorageLifecycleBanner />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LessonListPage />} />
          <Route path="/lessons/:lessonId/print/:segmentId" element={<PrintMaterialsPage />} />
          <Route path="/lessons/:lessonId/teach" element={<TeachPage />} />
          <Route path="/lessons/:lessonId" element={<EditorPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <Toasts />
    </>
  );
}
