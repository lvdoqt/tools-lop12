import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE } from '../api';
import { fetchKrokiPdf, renderTikzWithKroki } from '../lib/krokiTikz';
import './TexToPdfPage.css';

const DEFAULT_DOC = String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T5]{fontenc}
\usepackage{amsmath,amssymb}
\usepackage{tikz,tkz-tab}
\usepackage[a4paper,margin=2cm]{geometry}
\usepackage[loigiai]{ex_test}

\begin{document}

\begin{center}
{\Large\bfseries ĐỀ KIỂM TRA GIỮA KÌ I}\\[3pt]
Môn: Toán 12 -- Thời gian làm bài: 90 phút
\end{center}
\vspace{4pt}

\begin{ex}%[2D1N1-2]
\immini{
Cho hàm số bậc ba $y=f(x)$ có đồ thị như hình vẽ bên. Hàm số đã cho đạt cực tiểu tại điểm nào dưới đây?
\choice
{$x=-1$}
{\True $x=1$}
{$x=3$}
{$x=-2$}
}{
\begin{tikzpicture}[scale=0.65,>=stealth,line join=round,line cap=round]
  \draw[->] (-2.6,0) -- (2.8,0) node[below] {$x$};
  \draw[->] (0,-1.8) -- (0,3.8) node[left] {$y$};
  \draw[smooth,samples=100,domain=-1.92:1.95,thick,blue] plot(\x,{(\x)^3-3*(\x)+1});
  \draw[dashed] (-1,0) node[below] {$-1$} -- (-1,3) -- (0,3) node[right] {$3$};
  \draw[dashed] (1,0) node[above] {$1$} -- (1,-1) -- (0,-1) node[left] {$-1$};
  \fill (-1,3) circle (1.5pt) (1,-1) circle (1.5pt) (0,1) circle (1.5pt);
  \node[below left] at (0,0) {$O$};
  \node[left] at (0,1) {$1$};
\end{tikzpicture}
}
\loigiai{
Quan sát đồ thị hàm số $y=f(x)$, tại $x=1$ đồ thị đi xuống rồi đi lên nên hàm số đạt cực tiểu tại $x=1$ (với $y_{\text{CT}}=-1$).
}
\end{ex}

\begin{ex}%[2D1N1-1]
Cho hàm số $y=f(x)$ có bảng biến thiên như sau:
\begin{center}
\begin{tikzpicture}
  \tkzTabInit[nocadre=false,lgt=1.2,espcl=2.4,deltacl=0.6]
  {$x$/0.7,$f'(x)$/0.7,$f(x)$/2}
  {$-\infty$,$-1$,$1$,$+\infty$}
  \tkzTabLine{,+,0,-,0,+,}
  \tkzTabVar{-/$-\infty$,+/$3$,-/$-1$,+/$+\infty$}
\end{tikzpicture}
\end{center}
Hàm số đã cho nghịch biến trên khoảng nào dưới đây?
\choice
{$(-\infty;-1)$}
{\True $(-1;1)$}
{$(1;+\infty)$}
{$(-1;3)$}
\loigiai{
Dựa vào bảng biến thiên, ta thấy $f'(x)<0$ trên khoảng $(-1;1)$ nên hàm số nghịch biến trên khoảng $(-1;1)$.
}
\end{ex}

\end{document}
`;

const LEGACY_DEFAULT_SIG = 'Cho hình chóp $S.ABC$ có $SA$ vuông góc với đáy, $SA=3$, diện tích đáy bằng $4$.';

const KEY = {
  source: 'stex2.source',
  name: 'stex2.name',
  engine: 'stex2.engine',
  theme: 'stex2.theme',
  split: 'stex2.split',
  pdf: 'stex2.pdf',
  pdfHash: 'stex2.pdfHash',
};

const LOCAL_HELPER_URL = 'http://127.0.0.1:5178';
const TOKEN_RE = /(\\[a-zA-Z@]+\*?)|(%[^\n]*)|(\$\$[\s\S]*?\$\$|\$[^$\n]*\$)|(\\.)/g;

function escHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function hashSource(src) {
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}:${src.length}`;
}

function fileSafe(name) {
  const clean = String(name || 'bai-viet')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || 'bai-viet';
}

function highlightLatex(src) {
  let out = '';
  let last = 0;
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(src))) {
    out += escHtml(src.slice(last, m.index));
    const cls = m[1]
      ? 'stex-tok-cmd'
      : m[2]
        ? 'stex-tok-com'
        : m[3]
          ? 'stex-tok-math'
          : 'stex-tok-esc';
    out += `<span class="${cls}">${escHtml(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  out += escHtml(src.slice(last));
  if (out.endsWith('\n')) out += ' ';
  return out;
}

export default function TexToPdfPage() {
  const [source, setSource] = useState(() => {
    try {
      const saved = localStorage.getItem(KEY.source);
      if (saved && saved.trim() && !saved.includes(LEGACY_DEFAULT_SIG)) return saved;
      return DEFAULT_DOC;
    } catch {
      return DEFAULT_DOC;
    }
  });

  const [docName, setDocName] = useState(() => {
    try {
      return localStorage.getItem(KEY.name) || 'Đề mẫu';
    } catch {
      return 'Đề mẫu';
    }
  });

  const [engine, setEngine] = useState(() => {
    try {
      const saved = localStorage.getItem(KEY.engine);
      return saved === 'xelatex' ? 'xelatex' : 'pdflatex';
    } catch {
      return 'pdflatex';
    }
  });

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(KEY.theme);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [split, setSplit] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(KEY.split));
      return Number.isFinite(saved) && saved > 0 ? clamp(saved, 0.28, 0.78) : 0.5;
    } catch {
      return 0.5;
    }
  });

  const [pdfOff, setPdfOff] = useState(() => typeof window !== 'undefined' && window.innerWidth < 720);
  const [dragging, setDragging] = useState(false);

  const [savedLabel, setSavedLabel] = useState('Đã lưu');
  const [dirty, setDirty] = useState(false);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });

  const [busy, setBusy] = useState(false);
  const [compileMs, setCompileMs] = useState(null);
  const [errors, setErrors] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [rawLog, setRawLog] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [logView, setLogView] = useState('problems');
  const [alertText, setAlertText] = useState('');

  const [hasPdf, setHasPdf] = useState(false);
  const [stale, setStale] = useState(false);
  const [page, setPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [fallbackMode, setFallbackMode] = useState(false);

  const [serverState, setServerState] = useState({
    ok: null,
    text: 'Đang kiểm tra TeX…',
    mode: null, // 'backend' | 'local-helper' | 'kroki'
    xelatex: true,
  });

  const [toasts, setToasts] = useState([]);

  const appRef = useRef(null);
  const workRef = useRef(null);
  const sidebarRef = useRef(null);
  const splitterRef = useRef(null);
  const codeRef = useRef(null);
  const highlightRef = useRef(null);
  const gutterInnerRef = useRef(null);
  const fileInputRef = useRef(null);
  const pdfScrollRef = useRef(null);
  const pdfPagesRef = useRef(null);

  const pdfBytesRef = useRef(null);
  const pdfUrlRef = useRef(null);
  const pdfDocRef = useRef(null);
  const pdfjsRef = useRef(null);
  const pdfjsFailedRef = useRef(false);
  const renderGenRef = useRef(0);
  const pageRef = useRef(1);
  const zoomRef = useRef(1);
  const busyRef = useRef(false);
  const serverModeRef = useRef(null);
  const sourceRef = useRef(source);
  const engineRef = useRef(engine);
  const docNameRef = useRef(docName);
  const saveTimerRef = useRef(null);

  sourceRef.current = source;
  engineRef.current = engine;
  docNameRef.current = docName;
  zoomRef.current = zoom;
  pageRef.current = page;

  const toast = useCallback((message, kind = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // Stats & Syntax Highlighting
  const linesCount = useMemo(() => source.split('\n').length, [source]);
  const exCount = useMemo(() => (source.match(/\\begin\{ex\}/g) || []).length, [source]);
  const highlightedHtml = useMemo(() => highlightLatex(source), [source]);

  // Document title
  useEffect(() => {
    const prev = document.title;
    document.title = `${docName.trim() || 'Đề mẫu'} — S.TeX`;
    return () => {
      document.title = prev;
    };
  }, [docName]);

  // Persist theme
  useEffect(() => {
    try {
      localStorage.setItem(KEY.theme, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  // Autosave
  const scheduleSave = useCallback((nextSource, nextName, nextEngine) => {
    setSavedLabel('Đang lưu…');
    setDirty(true);
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem(KEY.source, nextSource);
        localStorage.setItem(KEY.name, (nextName || '').trim() || 'Đề mẫu');
        localStorage.setItem(KEY.engine, nextEngine);
      } catch {
        /* ignore storage quota */
      }
      setSavedLabel('Đã lưu');
      setDirty(false);
    }, 420);
  }, []);

  const syncScroll = useCallback(() => {
    const el = codeRef.current;
    if (!el) return;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = el.scrollTop;
      highlightRef.current.scrollLeft = el.scrollLeft;
    }
    if (gutterInnerRef.current) {
      gutterInnerRef.current.style.transform = `translateY(${-el.scrollTop}px)`;
    }
  }, []);

  const updateCursor = useCallback(() => {
    const el = codeRef.current;
    if (!el) return;
    const pos = el.selectionStart || 0;
    const before = el.value.slice(0, pos);
    const line = before.split('\n').length;
    const col = pos - before.lastIndexOf('\n');
    setCursor({ line, col });
  }, []);

  const insertAtCursor = useCallback(
    (text) => {
      const el = codeRef.current;
      if (!el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = el.value.slice(0, start) + text + el.value.slice(end);
      setSource(next);
      scheduleSave(next, docNameRef.current, engineRef.current);
      if (pdfBytesRef.current) setStale(true);
      requestAnimationFrame(() => {
        if (!codeRef.current) return;
        const caret = start + text.length;
        codeRef.current.setSelectionRange(caret, caret);
        updateCursor();
        syncScroll();
      });
    },
    [scheduleSave, syncScroll, updateCursor],
  );

  const gotoLine = useCallback(
    (line) => {
      const el = codeRef.current;
      if (!el) return;
      const lines = el.value.split('\n');
      if (!line || line < 1 || line > lines.length) return;
      let offset = 0;
      for (let i = 0; i < line - 1; i++) offset += lines[i].length + 1;
      const end = offset + lines[line - 1].length;
      el.focus();
      el.setSelectionRange(offset, end);
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 23;
      el.scrollTop = Math.max(0, (line - 1) * lineHeight - el.clientHeight / 3);
      syncScroll();
      updateCursor();
    },
    [syncScroll, updateCursor],
  );

  // ───────────────────────── PDF.js Renderer ─────────────────────────

  const makePdfUrl = useCallback((bytes) => {
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    pdfUrlRef.current = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    return pdfUrlRef.current;
  }, []);

  const getPdfjs = useCallback(async () => {
    if (pdfjsRef.current) return pdfjsRef.current;
    if (pdfjsFailedRef.current) throw new Error('PDF.js không khả dụng');
    try {
      const pdfjsUrl = `${window.location.origin}/stex-assets/vendor-pdf.js`;
      const mod = await import(/* @vite-ignore */ pdfjsUrl);
      mod.GlobalWorkerOptions.workerSrc = `${window.location.origin}/stex-assets/pdf.worker.min.mjs`;
      pdfjsRef.current = mod;
      return mod;
    } catch (err) {
      pdfjsFailedRef.current = true;
      throw err;
    }
  }, []);

  const scrollToPage = useCallback((targetPage, smooth = false) => {
    const pagesEl = pdfPagesRef.current;
    const scrollEl = pdfScrollRef.current;
    if (!pagesEl || !scrollEl) return;
    const node = [...pagesEl.children].find((n) => Number(n.dataset.page) === targetPage);
    if (!node) return;
    const top =
      node.getBoundingClientRect().top -
      scrollEl.getBoundingClientRect().top +
      scrollEl.scrollTop -
      14;
    scrollEl.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const fallbackPdf = useCallback(
    (bytes) => {
      const url = makePdfUrl(bytes);
      const pagesEl = pdfPagesRef.current;
      if (pagesEl) {
        pagesEl.textContent = '';
        const frame = document.createElement('iframe');
        frame.className = 'stex-pdf-frame';
        frame.title = 'Bản xem trước PDF';
        frame.src = `${url}#toolbar=0&navpanes=0&view=FitH`;
        pagesEl.append(frame);
      }
      setFallbackMode(true);
      setHasPdf(true);
      setNumPages(0);
    },
    [makePdfUrl],
  );

  const renderPdf = useCallback(
    async (bytes, { targetPage = 1, targetZoom } = {}) => {
      if (!bytes) return;
      const gen = ++renderGenRef.current;
      const effectiveZoom = targetZoom ?? zoomRef.current;

      let mod;
      try {
        mod = await getPdfjs();
      } catch {
        if (gen === renderGenRef.current) fallbackPdf(bytes);
        return;
      }

      let doc;
      try {
        doc = await mod.getDocument({ data: bytes.slice() }).promise;
      } catch {
        if (gen === renderGenRef.current) fallbackPdf(bytes);
        return;
      }

      if (gen !== renderGenRef.current) {
        doc.destroy().catch(() => {});
        return;
      }

      if (pdfDocRef.current && pdfDocRef.current !== doc) {
        pdfDocRef.current.destroy().catch(() => {});
      }
      pdfDocRef.current = doc;
      setFallbackMode(false);

      const scrollEl = pdfScrollRef.current;
      const pagesEl = pdfPagesRef.current;
      if (!scrollEl || !pagesEl) return;

      const width = Math.max(180, scrollEl.clientWidth - 52);
      const first = await doc.getPage(1);
      const base = first.getViewport({ scale: 1 }).width;
      const fit = width / base;
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      pagesEl.textContent = '';

      for (let n = 1; n <= doc.numPages; n++) {
        if (gen !== renderGenRef.current) return;
        const pdfPage = await doc.getPage(n);
        const viewport = pdfPage.getViewport({ scale: fit * effectiveZoom });
        const wrap = document.createElement('div');
        wrap.className = 'stex-pdf-page';
        wrap.dataset.page = String(n);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        wrap.append(canvas);
        pagesEl.append(wrap);
        const ctx = canvas.getContext('2d', { alpha: false });
        await pdfPage.render({
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
        }).promise;
      }

      if (gen !== renderGenRef.current) return;

      setHasPdf(true);
      setNumPages(doc.numPages);
      const clampedPage = clamp(targetPage, 1, doc.numPages);
      setPage(clampedPage);
      if (clampedPage > 1) scrollToPage(clampedPage);
    },
    [fallbackPdf, getPdfjs, scrollToPage],
  );

  // ResizeObserver for PDF scroll area
  useEffect(() => {
    const scrollEl = pdfScrollRef.current;
    if (!scrollEl) return undefined;
    let lastWidth = scrollEl.clientWidth;
    let timer = null;
    const observer = new ResizeObserver(() => {
      const width = scrollEl.clientWidth;
      if (Math.abs(width - lastWidth) < 8) return;
      lastWidth = width;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (pdfBytesRef.current && width > 0 && !pdfOff) {
          renderPdf(pdfBytesRef.current, { targetPage: pageRef.current });
        }
      }, 220);
    });
    observer.observe(scrollEl);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [pdfOff, renderPdf]);

  // Track current page on scroll
  useEffect(() => {
    const scrollEl = pdfScrollRef.current;
    if (!scrollEl) return undefined;
    let ticking = false;
    const onScroll = () => {
      if (ticking || !pdfDocRef.current || !pdfPagesRef.current) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const top = scrollEl.getBoundingClientRect().top + 90;
        let current = 1;
        for (const node of pdfPagesRef.current.children) {
          if (node.getBoundingClientRect().top <= top) {
            current = Number(node.dataset.page) || current;
          }
        }
        if (current !== pageRef.current) {
          setPage(current);
        }
      });
    };
    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    return () => scrollEl.removeEventListener('scroll', onScroll);
  }, []);

  // Cleanup URLs / PDF doc on unmount
  useEffect(() => {
    return () => {
      clearTimeout(saveTimerRef.current);
      if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
      if (pdfDocRef.current) pdfDocRef.current.destroy().catch(() => {});
    };
  }, []);

  // ───────────────────────── Server Check & Compile ─────────────────────────

  const checkServer = useCallback(async () => {
    const isLocalHost =
      typeof window !== 'undefined' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
    const hasCustomApiBase = Boolean(import.meta.env?.VITE_API_BASE_URL);

    // 1. Check FastAPI backend /api/stex/status (only on localhost or when VITE_API_BASE_URL is configured)
    if (isLocalHost || hasCustomApiBase) {
      try {
        const res = await fetch(`${API_BASE}/stex/status`);
        if (res.ok) {
          const s = await res.json();
          if (s.app === 'sang-tex' && (s.pdflatex || s.xelatex)) {
            const dist = s.dist === 'miktex' ? 'MiKTeX' : s.dist === 'texlive' ? 'TeX Live' : 'TeX';
            serverModeRef.current = 'backend';
            setServerState({
              ok: true,
              text: `${dist}${s.exTest ? ` · ex_test ${s.exTest}` : ''}`,
              mode: 'backend',
              xelatex: Boolean(s.xelatex),
            });
            if (!s.xelatex && engineRef.current === 'xelatex') setEngine('pdflatex');
            return { mode: 'backend', status: s };
          }
        }
      } catch {
        /* backend unreachable or no local TeX */
      }
    }

    // 2. Check S.TeX local helper on 127.0.0.1:5178
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1400);
      const res = await fetch(`${LOCAL_HELPER_URL}/api/status`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const s = await res.json();
        if (s.app === 'sang-tex' && (s.pdflatex || s.xelatex)) {
          const dist = s.dist === 'miktex' ? 'MiKTeX' : s.dist === 'texlive' ? 'TeX Live' : 'TeX';
          serverModeRef.current = 'local-helper';
          setServerState({
            ok: true,
            text: `${dist}${s.exTest ? ` · ex_test ${s.exTest}` : ''}`,
            mode: 'local-helper',
            xelatex: Boolean(s.xelatex),
          });
          if (!s.xelatex && engineRef.current === 'xelatex') setEngine('pdflatex');
          return { mode: 'local-helper', status: s };
        }
      }
    } catch {
      /* helper not running */
    }

    // 3. Fallback to Cloud Kroki TeX Engine
    serverModeRef.current = 'kroki';
    setServerState({
      ok: true,
      text: 'Cloud · Kroki TeX',
      mode: 'kroki',
      xelatex: false,
    });
    if (engineRef.current === 'xelatex') setEngine('pdflatex');
    return { mode: 'kroki', status: null };
  }, []);

  const applyCompileResult = useCallback(
    (data) => {
      const nextErrors = data.errors || [];
      const nextWarnings = data.warnings || [];
      setErrors(nextErrors);
      setWarnings(nextWarnings);
      setRawLog(data.log || 'Chưa có nhật ký.');
      setCompileMs(data.ms ?? null);

      if (data.pdf) {
        const bytes = fromBase64(data.pdf);
        pdfBytesRef.current = bytes;
        makePdfUrl(bytes);
        setHasPdf(true);
        setStale(false);
        try {
          sessionStorage.setItem(KEY.pdf, data.pdf);
          localStorage.setItem(KEY.pdfHash, hashSource(sourceRef.current));
        } catch {
          /* sessionStorage quota exceeded */
        }
        renderPdf(bytes, { targetPage: 1 });
      }

      if (nextErrors.length) {
        setAlertText(`${nextErrors.length} lỗi biên dịch — bấm để xem chi tiết`);
        setLogOpen(true);
        setLogView('problems');
      } else {
        setAlertText(data.pdf ? '' : 'Không tạo được PDF — xem nhật ký TeX');
      }
      if (!data.pdf && pdfBytesRef.current) setStale(true);
    },
    [makePdfUrl, renderPdf],
  );

  const compile = useCallback(
    async ({ auto = false } = {}) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);

      const mode = serverModeRef.current || 'backend';
      const currentSource = sourceRef.current;
      const currentEngine = engineRef.current;

      try {
        if (mode === 'backend' || mode === 'local-helper') {
          const url = mode === 'backend' ? `${API_BASE}/stex/compile` : `${LOCAL_HELPER_URL}/api/compile`;
          const headers = { 'content-type': 'application/json' };
          if (mode === 'local-helper') headers['x-sang-tex'] = '1';

          const res = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              main: 'main.tex',
              files: [{ name: 'main.tex', content: currentSource }],
              engine: currentEngine,
              keep: true,
              session: 'stex-local',
            }),
          });

          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(data?.detail || data?.error || `Máy chủ trả về ${res.status}`);
          }
          applyCompileResult(data);
        } else {
          // Cloud fallback via Kroki TeX
          const started = performance.now();
          let pdfBlob = null;
          try {
            const krokiRes = await renderTikzWithKroki(currentSource, { mode: 'a4' });
            pdfBlob = krokiRes.pdfBlob;
            if (!pdfBlob && krokiRes.document) {
              pdfBlob = await fetchKrokiPdf(krokiRes.document);
            }
          } catch (err) {
            const ms = Math.round(performance.now() - started);
            applyCompileResult({
              ok: false,
              pdf: null,
              errors: [{ file: 'main.tex', line: 0, message: err.message || 'Kroki biên dịch lỗi' }],
              warnings: [],
              log: String(err.message || err),
              ms,
            });
            return;
          }
          const bytes = new Uint8Array(await pdfBlob.arrayBuffer());
          const ms = Math.round(performance.now() - started);
          applyCompileResult({
            ok: true,
            pdf: toBase64(bytes),
            errors: [],
            warnings: [],
            log: 'Biên dịch thành công qua Cloud Kroki TeX.',
            ms,
          });
        }
      } catch (err) {
        setCompileMs(null);
        if (!auto) toast(err.message || 'Biên dịch thất bại', 'error');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [applyCompileResult, toast],
  );

  // Boot: check server, restore cached PDF or auto-compile
  useEffect(() => {
    let cancelled = false;
    let cached = null;
    try {
      cached = sessionStorage.getItem(KEY.pdf);
    } catch {
      cached = null;
    }

    checkServer().then(() => {
      if (cancelled) return;
      if (cached) {
        try {
          const bytes = fromBase64(cached);
          pdfBytesRef.current = bytes;
          makePdfUrl(bytes);
          setHasPdf(true);
          renderPdf(bytes, { targetPage: 1 });
          let oldHash = null;
          try {
            oldHash = localStorage.getItem(KEY.pdfHash);
          } catch {
            oldHash = null;
          }
          if (oldHash && oldHash !== hashSource(sourceRef.current)) setStale(true);
          return;
        } catch {
          /* corrupted cached pdf -> recompile */
        }
      }
      compile({ auto: true });
    });

    return () => {
      cancelled = true;
    };
  }, [checkServer, compile, makePdfUrl, renderPdf]);

  // Download PDF
  const downloadPdf = useCallback(() => {
    if (!pdfBytesRef.current) return;
    const url = pdfUrlRef.current || makePdfUrl(pdfBytesRef.current);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileSafe(docNameRef.current)}.pdf`;
    document.body.append(a);
    a.click();
    a.remove();
  }, [makePdfUrl]);

  // Global keyboard shortcuts (Ctrl+Enter compile, Ctrl+S download PDF)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        compile();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        downloadPdf();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [compile, downloadPdf]);

  // Splitter dragging
  useEffect(() => {
    if (!dragging) return undefined;
    const onMove = (e) => {
      const work = workRef.current?.getBoundingClientRect();
      const side = sidebarRef.current?.getBoundingClientRect().width || 0;
      const splitterW = splitterRef.current?.offsetWidth || 6;
      if (!work) return;
      const avail = work.width - side - splitterW;
      if (avail <= 0) return;
      const next = clamp((e.clientX - work.left - side - splitterW / 2) / avail, 0.28, 0.78);
      setSplit(next);
      try {
        localStorage.setItem(KEY.split, next.toFixed(4));
      } catch {
        /* ignore */
      }
    };
    const onUp = () => setDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging]);

  // Zoom & pagination handlers
  const zoomBy = useCallback(
    (factor) => {
      if (!pdfBytesRef.current) return;
      const next = clamp(Math.round(zoomRef.current * factor * 100) / 100, 0.4, 3);
      setZoom(next);
      renderPdf(pdfBytesRef.current, { targetPage: pageRef.current, targetZoom: next });
    },
    [renderPdf],
  );

  const fitWidth = useCallback(() => {
    if (!pdfBytesRef.current) return;
    setZoom(1);
    renderPdf(pdfBytesRef.current, { targetPage: pageRef.current, targetZoom: 1 });
  }, [renderPdf]);

  const handlePrevPage = () => {
    if (!numPages) return;
    const next = clamp(page - 1, 1, numPages);
    setPage(next);
    scrollToPage(next, true);
  };

  const handleNextPage = () => {
    if (!numPages) return;
    const next = clamp(page + 1, 1, numPages);
    setPage(next);
    scrollToPage(next, true);
  };

  const handleTogglePdf = () => {
    setPdfOff((prev) => {
      const next = !prev;
      if (!next && pdfBytesRef.current) {
        requestAnimationFrame(() => renderPdf(pdfBytesRef.current, { targetPage: pageRef.current }));
      }
      return next;
    });
  };

  const handleOpenFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result;
      if (typeof content === 'string') {
        const nextName = file.name.replace(/\.tex$/i, '') || docName;
        setSource(content);
        setDocName(nextName);
        scheduleSave(content, nextName, engine);
        if (pdfBytesRef.current) setStale(true);
        toast(`Đã mở ${file.name}`, 'success');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCodeKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      insertAtCursor('  ');
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const el = codeRef.current;
      if (!el) return;
      const pos = el.selectionStart;
      const lineStart = el.value.lastIndexOf('\n', pos - 1) + 1;
      const indent = /^[ \t]*/.exec(el.value.slice(lineStart, pos))?.[0] || '';
      e.preventDefault();
      insertAtCursor(`\n${indent}`);
    }
  };

  const problemRows = useMemo(() => {
    return [
      ...errors.map((e) => ({
        kind: 'error',
        file: e.file || 'TeX',
        line: e.line || 0,
        message: e.message || '',
      })),
      ...warnings.map((w) =>
        typeof w === 'string'
          ? { kind: 'warn', file: 'Cảnh báo', line: 0, message: w }
          : { kind: 'warn', file: w.file || 'Cảnh báo', line: w.line || 0, message: w.message || '' },
      ),
    ];
  }, [errors, warnings]);

  return (
    <div
      ref={appRef}
      className={`stex-app${pdfOff ? ' pdf-off' : ''}${dragging ? ' dragging' : ''}`}
      data-theme={theme}
      style={{ '--split': String(split) }}
    >
      <header className="stex-topbar">
        <Link className="stex-brand" to="/" title="Về trang chủ Công cụ cho Giáo Viên" aria-label="S.TeX — Về trang chủ">
          <span className="stex-brand-mark">
            T<sub>E</sub>X
          </span>
          <span className="stex-brand-word">
            S<span className="stex-brand-dot">.</span>TeX
          </span>
        </Link>

        <div className="stex-title-wrap">
          <input
            className="stex-doc-name"
            value={docName}
            onChange={(e) => {
              setDocName(e.target.value);
              scheduleSave(source, e.target.value, engine);
            }}
            spellCheck="false"
            aria-label="Tên tài liệu"
          />
          <span className="stex-saved">{savedLabel}</span>
        </div>

        <div className="stex-top-actions">
          <label className="stex-engine">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16M4 12h10M4 17h7" />
            </svg>
            <select
              value={engine}
              onChange={(e) => {
                setEngine(e.target.value);
                scheduleSave(source, docName, e.target.value);
                if (pdfBytesRef.current) setStale(true);
              }}
              aria-label="Trình biên dịch"
            >
              <option value="pdflatex">pdfLaTeX</option>
              <option value="xelatex" disabled={!serverState.xelatex}>
                {serverState.xelatex ? 'XeLaTeX' : 'XeLaTeX (chưa có)'}
              </option>
            </select>
          </label>

          <button
            className={`stex-btn primary${busy ? ' busy' : ''}`}
            type="button"
            disabled={busy}
            onClick={() => compile()}
            title="Biên dịch (Ctrl+Enter)"
          >
            <span className="stex-spinner" aria-hidden="true" />
            <svg className="stex-play" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5z" />
            </svg>
            <span>{busy ? 'Đang biên dịch…' : 'Biên dịch'}</span>
            <kbd>Ctrl ↵</kbd>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".tex,.txt"
            style={{ display: 'none' }}
            onChange={handleOpenFile}
          />
          <button
            className="stex-icon-btn"
            type="button"
            title="Mở file .tex từ máy tính"
            onClick={() => fileInputRef.current?.click()}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
            </svg>
          </button>

          <button
            className="stex-icon-btn"
            type="button"
            title="Tải PDF (Ctrl+S)"
            disabled={!hasPdf}
            onClick={downloadPdf}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 18v2h14v-2" />
            </svg>
          </button>

          <button
            className="stex-icon-btn"
            type="button"
            title="Ẩn/hiện bản xem trước"
            onClick={handleTogglePdf}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
              <circle cx="12" cy="12" r="2.6" />
            </svg>
          </button>

          <button
            className="stex-icon-btn"
            type="button"
            title="Đổi giao diện sáng/tối"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          >
            <svg className="stex-icon-moon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 14.5A8 8 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
            </svg>
            <svg className="stex-icon-sun" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
            </svg>
          </button>
        </div>
      </header>

      <main className="stex-work" ref={workRef}>
        <aside className="stex-sidebar" ref={sidebarRef}>
          <div className="stex-side-head">
            <span>Tệp</span>
          </div>
          <ul className="stex-filelist">
            <li className="stex-file active">
              <span className="stex-file-badge">T</span>
              <span className="stex-file-name">main.tex</span>
              <span className={`stex-file-dot${dirty ? ' on' : ''}`} />
            </li>
          </ul>

          <div className="stex-side-head">
            <span>Thống kê</span>
          </div>
          <dl className="stex-stats">
            <div>
              <dt>Dòng</dt>
              <dd>{linesCount}</dd>
            </div>
            <div>
              <dt>Ký tự</dt>
              <dd>{source.length.toLocaleString('vi-VN')}</dd>
            </div>
            <div>
              <dt>Câu hỏi</dt>
              <dd>{exCount}</dd>
            </div>
          </dl>

          <div className="stex-side-head">
            <span>Phím tắt</span>
          </div>
          <ul className="stex-shortcuts">
            <li>
              <kbd>Ctrl</kbd>
              <kbd>↵</kbd>
              <span>Biên dịch</span>
            </li>
            <li>
              <kbd>Ctrl</kbd>
              <kbd>S</kbd>
              <span>Tải PDF</span>
            </li>
            <li>
              <kbd>Tab</kbd>
              <span>Thụt lề</span>
            </li>
          </ul>

          <div className="stex-side-foot">
            <span
              className={`stex-conn-dot${serverState.ok === true ? ' ok' : serverState.ok === false ? ' bad' : ''}`}
            />
            <span title={serverState.text}>{serverState.text}</span>
          </div>
        </aside>

        <section className="stex-editor-pane">
          <div className="stex-tabs">
            <div className="stex-tab active">
              <span className="stex-file-badge">T</span> main.tex
            </div>
            <div className="stex-tab-spacer" />
            <button
              className="stex-ghost-btn"
              type="button"
              title="Xem lỗi và nhật ký TeX"
              onClick={() => {
                if (logOpen) setLogOpen(false);
                else {
                  setLogOpen(true);
                  setLogView('problems');
                }
              }}
            >
              Nhật ký
              <span className="stex-badge" hidden={!errors.length}>
                {errors.length}
              </span>
            </button>
          </div>

          <div className="stex-editor-body">
            <div className="stex-gutter" aria-hidden="true">
              <div className="stex-gutter-inner" ref={gutterInnerRef}>
                {Array.from({ length: linesCount }, (_, i) => (
                  <div key={i + 1}>{i + 1}</div>
                ))}
              </div>
            </div>
            <div className="stex-code-area">
              <pre ref={highlightRef} className="stex-highlight" aria-hidden="true">
                <code dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
              </pre>
              <textarea
                ref={codeRef}
                className="stex-code"
                value={source}
                onChange={(e) => {
                  const next = e.target.value;
                  setSource(next);
                  updateCursor();
                  scheduleSave(next, docName, engine);
                  if (pdfBytesRef.current) setStale(true);
                }}
                onScroll={syncScroll}
                onClick={updateCursor}
                onKeyUp={updateCursor}
                onSelect={updateCursor}
                onKeyDown={handleCodeKeyDown}
                spellCheck="false"
                wrap="off"
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                aria-label="Mã LaTeX"
              />
            </div>
          </div>

          <div className="stex-log-panel" hidden={!logOpen}>
            <div className="stex-log-head">
              <div className="stex-log-tabs">
                <button
                  className={`stex-log-tab${logView === 'problems' ? ' active' : ''}`}
                  type="button"
                  onClick={() => setLogView('problems')}
                >
                  Vấn đề
                </button>
                <button
                  className={`stex-log-tab${logView === 'raw' ? ' active' : ''}`}
                  type="button"
                  onClick={() => setLogView('raw')}
                >
                  Nhật ký TeX
                </button>
              </div>
              <button
                className="stex-icon-btn small"
                type="button"
                title="Đóng"
                onClick={() => setLogOpen(false)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <div className="stex-log-body">
              <div className="stex-problem-list" hidden={logView !== 'problems'}>
                {problemRows.length === 0 ? (
                  <div className="stex-problem-empty">Không có lỗi hay cảnh báo.</div>
                ) : (
                  problemRows.map((row, idx) => (
                    <button
                      key={`${row.file}-${row.line}-${idx}`}
                      type="button"
                      className={`stex-problem ${row.kind}`}
                      style={row.kind === 'error' && row.line ? undefined : { cursor: 'default' }}
                      title={row.kind === 'error' && row.line ? `Tới dòng ${row.line}` : undefined}
                      onClick={() => {
                        if (row.kind === 'error' && row.line) gotoLine(row.line);
                      }}
                    >
                      <span className="stex-problem-loc">
                        {row.line ? `${row.file}:${row.line}` : row.file}
                      </span>
                      <span className="stex-problem-msg">{row.message}</span>
                    </button>
                  ))
                )}
              </div>
              <pre className="stex-raw-log" hidden={logView !== 'raw'}>
                {rawLog || 'Chưa có nhật ký.'}
              </pre>
            </div>
          </div>

          <div className="stex-statusbar">
            <span>
              Dòng {cursor.line}, Cột {cursor.col}
            </span>
            <span className="stex-status-problems" hidden={!errors.length}>
              {errors.length ? `${errors.length} lỗi` : ''}
            </span>
            <span className="stex-grow" />
            <span style={{ color: errors.length ? 'var(--danger)' : 'var(--text-faint)' }}>
              {compileMs != null ? `${(compileMs / 1000).toFixed(1).replace('.', ',')} s` : ''}
            </span>
            <span>UTF-8</span>
            <span>LaTeX</span>
            <span>{engine === 'xelatex' ? 'XeLaTeX' : 'pdfLaTeX'}</span>
          </div>
        </section>

        <div
          ref={splitterRef}
          className="stex-splitter"
          title="Kéo để đổi độ rộng"
          onPointerDown={(e) => {
            setDragging(true);
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
        />

        <section className="stex-pdf-pane">
          <div className="stex-pdf-bar">
            <div className="stex-pdf-group">
              <button
                className="stex-icon-btn small"
                type="button"
                title="Trang trước"
                onClick={handlePrevPage}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m14.5 6-6 6 6 6" />
                </svg>
              </button>
              <span className="stex-page-info">
                {fallbackMode ? 'PDF' : numPages ? `${page} / ${numPages}` : '– / –'}
              </span>
              <button
                className="stex-icon-btn small"
                type="button"
                title="Trang sau"
                onClick={handleNextPage}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m9.5 6 6 6-6 6" />
                </svg>
              </button>
            </div>

            <span className="stex-vsep" />

            <div className="stex-pdf-group">
              <button
                className="stex-icon-btn small"
                type="button"
                title="Thu nhỏ"
                onClick={() => zoomBy(1 / 1.15)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 12h12" />
                </svg>
              </button>
              <span className="stex-zoom-info">
                {fallbackMode ? 'Trình duyệt' : zoom === 1 ? 'Vừa khung' : `${Math.round(zoom * 100)}%`}
              </span>
              <button
                className="stex-icon-btn small"
                type="button"
                title="Phóng to"
                onClick={() => zoomBy(1.15)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 6v12M6 12h12" />
                </svg>
              </button>
              <button
                className="stex-icon-btn small"
                type="button"
                title="Vừa chiều rộng"
                onClick={fitWidth}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3" />
                </svg>
              </button>
            </div>

            <span className="stex-grow" />
            <span className="stex-stale" hidden={!(stale && hasPdf)}>
              Bản xem trước cũ
            </span>
            <button
              className="stex-icon-btn small"
              type="button"
              title="Biên dịch lại"
              onClick={() => compile()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 11a8 8 0 1 0-2.6 6M20 5v6h-6" />
              </svg>
            </button>
            <button
              className="stex-icon-btn small"
              type="button"
              title="Tải PDF"
              disabled={!hasPdf}
              onClick={downloadPdf}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 18v2h14v-2" />
              </svg>
            </button>
          </div>

          <div className="stex-pdf-scroll" ref={pdfScrollRef}>
            <div className="stex-pdf-pages" ref={pdfPagesRef} />
            <div className="stex-pdf-empty" hidden={hasPdf}>
              <div className="stex-empty-art">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 3h8l4 4v14H6z" />
                  <path d="M14 3v5h5M9 12h6M9 16h6" />
                </svg>
              </div>
              <h2>{busy ? 'Đang biên dịch…' : 'Chưa có bản xem trước'}</h2>
              <p>
                {busy ? (
                  'TeX đang tạo PDF từ mã của bạn.'
                ) : (
                  <>
                    Bấm <b>Biên dịch</b> để tạo PDF từ mã LaTeX.
                  </>
                )}
              </p>
              <button
                className="stex-btn primary"
                type="button"
                hidden={busy}
                onClick={() => compile()}
              >
                Biên dịch ngay
              </button>
            </div>
          </div>

          <div
            className="stex-pdf-alert"
            hidden={!alertText}
            onClick={(e) => {
              if (e.target.closest('button')) return;
              setLogOpen(true);
              setLogView('problems');
            }}
          >
            <span className="stex-alert-icon">!</span>
            <span className="stex-alert-text">{alertText}</span>
            <button
              className="stex-link-btn"
              type="button"
              onClick={() => {
                setLogOpen(true);
                setLogView('problems');
              }}
            >
              Xem chi tiết
            </button>
          </div>
        </section>
      </main>

      <div className="stex-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`stex-toast ${t.kind}`}>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
