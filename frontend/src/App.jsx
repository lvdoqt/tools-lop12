import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import Background from './components/Background';
import SeoManager from './components/SeoManager';
import HomePage from './pages/HomePage';
import JsonFormatterPage from './pages/JsonFormatterPage';
import TikzEditorPage from './pages/TikzEditorPage';
import TexToPdfPage from './pages/TexToPdfPage';
import PdfToolsPage from './pages/PdfToolsPage';
import LatexToJsonPage from './pages/LatexToJsonPage';
import CasioCalculatorPage from './pages/CasioCalculatorPage';

const HtmlEditorPage = lazy(() => import('./pages/HtmlEditorPage'));
const JsonToWordPage = lazy(() => import('./pages/JsonToWordPage'));
const WordShufflePage = lazy(() => import('./pages/WordShufflePage'));
const GradePage = lazy(() => import('./pages/GradePage'));

export default function App() {
  return (
    <BrowserRouter>
      <SeoManager />
      <Background />
      <Navbar />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/word-shuffle" element={<Suspense fallback={<main className="main-content">Đang mở Trộn đề Word…</main>}><WordShufflePage /></Suspense>} />
        <Route path="/cham-thi" element={<Suspense fallback={<main className="main-content">Đang mở Chấm trắc nghiệm 2025…</main>}><GradePage /></Suspense>} />
        <Route path="/grade" element={<Navigate to="/cham-thi" replace />} />
        <Route path="/json-formatter" element={<JsonFormatterPage />} />
        <Route path="/tikz-editor" element={<TikzEditorPage />} />
        <Route path="/tex-to-pdf" element={<TexToPdfPage />} />
        <Route path="/pdf-tools" element={<PdfToolsPage />} />
        <Route path="/latex-to-json" element={<LatexToJsonPage />} />
        <Route path="/may-tinh-casio-580" element={<CasioCalculatorPage />} />
        <Route path="/json-to-word" element={<Suspense fallback={<main className="main-content">Đang mở JSON to Word…</main>}><JsonToWordPage /></Suspense>} />
        <Route path="/edit-html" element={<Suspense fallback={<main className="main-content"><div className="tool-page">Đang mở trình soạn thảo…</div></main>}><HtmlEditorPage /></Suspense>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
