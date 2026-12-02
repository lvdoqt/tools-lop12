"""Local LaTeX compiler service modeled after S.TeX (d:/stex/server.mjs & texlog.mjs)."""

from __future__ import annotations

import atexit
import base64
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from typing import Any, Dict, List, Optional

TEX_DIR = Path(__file__).resolve().parent.parent / "assets" / "tex"
STY_PATH = TEX_DIR / "ex_test.sty"

WINDOWS = sys.platform == "win32"
ENGINES = {"pdflatex", "xelatex"}
TIMEOUT_SEC = float(os.getenv("SANG_TEX_TIMEOUT_MS", "180000")) / 1000.0
INSTALL_MIKTEX = os.getenv("SANG_TEX_MIKTEX_INSTALL", "1") != "0"
MAX_JOBS = 5

ALLOWED_EXT = {
    ".tex", ".sty", ".cls", ".png", ".jpg", ".jpeg", ".pdf", ".eps",
    ".csv", ".dat", ".txt", ".bib", ".def", ".cfg", ".clo", ".fd",
}
AUX_EXTS = (".aux", ".toc", ".lof", ".lot", ".out", ".bbl", ".nav", ".snm")
YEARS = (2027, 2026, 2025, 2024, 2023, 2022)

RERUN_RE = re.compile(
    r"Rerun to get|Label\(s\) may have changed|Please rerun|Table widths have changed"
)
FILE_LINE_RE = re.compile(r"^(?:\./|/)?([^:\n()]+\.(?:tex|sty|cls)):(\d+): (.*)$")
BANG_LINE_RE = re.compile(r"^! (.*)$")
L_LINE_RE = re.compile(r"^l\.(\d+)")
WARN_RE = re.compile(r"^(?:LaTeX|Package \S+) Warning: .*(?:Reference|multiply|Citation)")
OVERFULL_RE = re.compile(r"^Overfull \\hbox \((\d+)")

_tool_lock = threading.Lock()
_tool_cache: Optional[Dict[str, Any]] = None
_tool_cache_at: float = 0.0
_ex_test_version: Optional[str] = None
_ex_test_checked = False

_jobs_lock = threading.Lock()
_jobs: Dict[str, Dict[str, Any]] = {}
_by_session: Dict[str, str] = {}
_compile_sem = threading.Semaphore(2)


def parse_tex_log(log: str = "") -> Dict[str, List[Any]]:
    """Parse TeX .log output into structured errors and warnings (matching texlog.mjs)."""
    errors: List[Dict[str, Any]] = []
    warnings: List[str] = []
    seen: set[str] = set()
    lines = str(log).splitlines()

    for i, line in enumerate(lines):
        hit = FILE_LINE_RE.match(line)
        if hit:
            filename, line_no, message = hit.group(1), int(hit.group(2)), hit.group(3)
            if "Undefined control sequence" in message:
                for ctx in lines[i + 1 : i + 6]:
                    if re.match(r"^l\.\d+ ", ctx):
                        message += " — " + re.sub(r"^l\.\d+ ", "", ctx).strip()
                        break
            key = f"{filename}:{line_no}:{message}"
            if key not in seen:
                seen.add(key)
                errors.append({"file": filename, "line": line_no, "message": message})
            continue

        bang = BANG_LINE_RE.match(line)
        if bang:
            at = 0
            for ctx in lines[i + 1 : min(i + 30, len(lines))]:
                m = L_LINE_RE.match(ctx)
                if m:
                    at = int(m.group(1))
                    break
            key = f"!{bang.group(1)}:{at}"
            if key not in seen:
                seen.add(key)
                errors.append({"file": "", "line": at, "message": bang.group(1)})
            continue

        if WARN_RE.match(line):
            warnings.append(line)
        else:
            over = OVERFULL_RE.match(line)
            if over and int(over.group(1)) > 15:
                warnings.append(line)

    return {"errors": errors[:40], "warnings": warnings[:30]}


def _tex_folders() -> List[str]:
    if WINDOWS:
        local = os.environ.get("LOCALAPPDATA", "")
        pf = os.environ.get("ProgramFiles", r"C:\Program Files")
        pf86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
        folders = [
            os.path.join(local, "Programs", "MiKTeX", "miktex", "bin", "x64") if local else "",
            os.path.join(pf, "MiKTeX", "miktex", "bin", "x64"),
            os.path.join(pf86, "MiKTeX", "miktex", "bin", "x64"),
            *[rf"C:\texlive\{y}\bin\windows" for y in YEARS],
            *[rf"C:\texlive\{y}\bin\win32" for y in YEARS],
        ]
        return [f for f in folders if f]
    if sys.platform == "darwin":
        return ["/Library/TeX/texbin", "/usr/local/bin", "/opt/homebrew/bin", "/usr/bin"]
    return [
        *[f"/usr/local/texlive/{y}/bin/x86_64-linux" for y in YEARS],
        "/usr/local/bin",
        "/usr/bin",
    ]


def _tex_env() -> Dict[str, str]:
    env = dict(os.environ)
    path_key = "PATH"
    for k in env:
        if k.upper() == "PATH":
            path_key = k
            break
    sep = ";" if WINDOWS else ":"
    current = env.get(path_key, "").split(sep)
    merged: List[str] = []
    seen = set()
    for p in [*current, *_tex_folders()]:
        if p and p not in seen:
            seen.add(p)
            merged.append(p)
    env[path_key] = sep.join(merged)
    env["openin_any"] = "p"
    env["openout_any"] = "p"
    env["max_print_line"] = "10000"
    return env


def _run_cmd(cmd: str, args: List[str], cwd: Path, timeout: float = TIMEOUT_SEC) -> Dict[str, Any]:
    kwargs: Dict[str, Any] = {
        "cwd": str(cwd),
        "env": _tex_env(),
        "stdout": subprocess.PIPE,
        "stderr": subprocess.STDOUT,
    }
    if WINDOWS:
        kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        proc = subprocess.Popen([cmd, *args], **kwargs)
    except OSError as exc:
        return {"code": -1, "out": str(exc), "timed_out": False}

    timed_out = False
    try:
        raw_out, _ = proc.communicate(timeout=timeout)
        code = proc.returncode
    except subprocess.TimeoutExpired:
        timed_out = True
        if WINDOWS:
            subprocess.run(
                ["taskkill", "/pid", str(proc.pid), "/T", "/F"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                check=False,
            )
        else:
            proc.kill()
        try:
            raw_out, _ = proc.communicate(timeout=5)
        except Exception:
            raw_out = b""
        code = -1

    text = (raw_out or b"").decode("utf-8", errors="replace").replace("\r\n", "\n")
    return {"code": code, "out": text[-400_000:], "timed_out": timed_out}


def _detect_dist(version_line: Optional[str]) -> str:
    if not version_line:
        return ""
    if re.search(r"miktex", version_line, re.I):
        return "miktex"
    if re.search(r"tex\s*live|mactex|web2c|pdftex|xetex", version_line, re.I):
        return "texlive"
    return ""


def _probe(cmd: str, args: Optional[List[str]] = None, timeout: float = 20.0) -> Optional[str]:
    r = _run_cmd(cmd, args or ["--version"], Path(tempfile.gettempdir()), timeout=timeout)
    if r["code"] != 0:
        return None
    for line in r["out"].splitlines():
        stripped = line.strip()
        if stripped:
            return stripped
    return "ok"


def detect_tools() -> Dict[str, Any]:
    global _tool_cache, _tool_cache_at
    with _tool_lock:
        if _tool_cache is not None:
            if _tool_cache.get("pdflatex") or (time.monotonic() - _tool_cache_at) < 5.0:
                return dict(_tool_cache)

    pdflatex = _probe("pdflatex")
    xelatex = _probe("xelatex")
    found = {
        "pdflatex": pdflatex,
        "xelatex": xelatex,
        "dist": _detect_dist(pdflatex or xelatex),
    }
    with _tool_lock:
        _tool_cache = found
        _tool_cache_at = time.monotonic()
    return dict(found)


def get_ex_test_version() -> Optional[str]:
    global _ex_test_version, _ex_test_checked
    if _ex_test_checked:
        return _ex_test_version
    _ex_test_checked = True
    try:
        src = STY_PATH.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"ex_test version ([^,]+),", src, re.I) or re.search(
            r"ProvidesPackage\{ex_test\}\[([^,\]]+)", src, re.I
        )
        _ex_test_version = m.group(1).strip() if m else None
    except OSError:
        _ex_test_version = None
    return _ex_test_version


def get_stex_status() -> Dict[str, Any]:
    found = detect_tools()
    return {
        "app": "sang-tex",
        "platform": sys.platform,
        **found,
        "exTest": get_ex_test_version(),
    }


def _safe_name(name: Any) -> Optional[str]:
    if not isinstance(name, str) or not name or len(name) > 180:
        return None
    if name.startswith("/") or "\\" in name or "\x00" in name:
        return None
    if re.match(r"^[a-zA-Z]:", name):
        return None
    parts = name.split("/")
    if any(not p or p == ".." or p.startswith(".") or p.startswith("-") for p in parts):
        return None
    if re.search(r"latexmkrc", name, re.I):
        return None
    if Path(name).suffix.lower() not in ALLOWED_EXT:
        return None
    return name


def _engine_args(dist: str, main: str, synctex: bool = False) -> List[str]:
    if dist == "miktex":
        args = [
            "--interaction=nonstopmode",
            "--c-style-errors",
            "--disable-write18",
            "--enable-installer" if INSTALL_MIKTEX else "--disable-installer",
        ]
        if synctex:
            args.append("--synctex=1")
        args.append(main)
        return args
    args = [
        "-interaction=nonstopmode",
        "-file-line-error",
        "-no-shell-escape",
    ]
    if synctex:
        args.append("-synctex=1")
    args.append(main)
    return args


def _write_job(work_dir: Path, files: List[Dict[str, Any]]) -> None:
    provided_names = set()
    for f in files:
        name = _safe_name(f.get("name"))
        if not name:
            raise ValueError(f"Tên file không được phép: {str(f.get('name'))[:80]}")
        provided_names.add(name)
        target = work_dir / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if f.get("base64") is not None:
            target.write_bytes(base64.b64decode(str(f["base64"])))
        else:
            target.write_text(str(f.get("content") or ""), encoding="utf-8")

    if TEX_DIR.is_dir():
        for sty in TEX_DIR.glob("*.sty"):
            if sty.name not in provided_names:
                shutil.copy2(sty, work_dir / sty.name)


def _aux_state(work_dir: Path, base: str) -> str:
    h = hashlib.sha1()
    for ext in AUX_EXTS:
        h.update(ext.encode("ascii"))
        p = work_dir / f"{base}{ext}"
        if p.is_file():
            h.update(p.read_bytes())
    return h.hexdigest()


def _clear_aux(work_dir: Path, base: str) -> None:
    for ext in (*AUX_EXTS, ".pdf", ".synctex.gz"):
        p = work_dir / f"{base}{ext}"
        try:
            p.unlink(missing_ok=True)
        except OSError:
            pass


def _read_compile_result(work_dir: Path, base: str, r: Dict[str, Any]) -> Dict[str, Any]:
    log_path = work_dir / f"{base}.log"
    if log_path.is_file():
        log_text = log_path.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n")
    else:
        log_text = r["out"]

    pdf_path = work_dir / f"{base}.pdf"
    pdf_b64 = base64.b64encode(pdf_path.read_bytes()).decode("ascii") if pdf_path.is_file() else None
    parsed = parse_tex_log(log_text)
    errors = parsed["errors"]
    warnings = parsed["warnings"]

    if r["timed_out"]:
        errors.insert(
            0,
            {
                "file": "",
                "line": 0,
                "message": f"Quá {round(TIMEOUT_SEC)} giây — thường do thiếu ngoặc khiến TeX lặp vô hạn",
            },
        )
    if not pdf_b64 and not errors:
        tail = " ".join(r["out"].strip().splitlines()[-3:])
        errors.append({"file": "", "line": 0, "message": tail or "Không tạo được PDF"})

    return {
        "ok": bool(pdf_b64) and not errors,
        "pdf": pdf_b64,
        "errors": errors,
        "warnings": warnings,
        "log": log_text[-60_000:],
    }


def _get_workspace(session: Optional[str]) -> Dict[str, Any]:
    with _jobs_lock:
        if session and session in _by_session:
            existing = _jobs.get(_by_session[session])
            if existing and Path(existing["dir"]).is_dir():
                existing["at"] = time.time()
                return existing

        job_id = str(uuid.uuid4())
        work_dir = Path(tempfile.mkdtemp(prefix="sang-tex-ws-")).resolve()
        job = {
            "id": job_id,
            "dir": work_dir,
            "session": session or job_id,
            "written": set(),
            "lock": threading.Lock(),
            "at": time.time(),
        }
        _jobs[job_id] = job
        _by_session[job["session"]] = job_id

        while len(_jobs) > MAX_JOBS:
            oldest = min(_jobs.values(), key=lambda j: j["at"])
            _jobs.pop(oldest["id"], None)
            if _by_session.get(oldest["session"]) == oldest["id"]:
                _by_session.pop(oldest["session"], None)
            shutil.rmtree(oldest["dir"], ignore_errors=True)
        return job


def _cleanup_all_jobs() -> None:
    with _jobs_lock:
        for job in list(_jobs.values()):
            shutil.rmtree(job["dir"], ignore_errors=True)
        _jobs.clear()
        _by_session.clear()


atexit.register(_cleanup_all_jobs)


def compile_stex(
    main: str,
    files: List[Dict[str, Any]],
    engine: str = "pdflatex",
    keep: bool = False,
    session: Optional[str] = None,
    quick: bool = False,
) -> Dict[str, Any]:
    if engine not in ENGINES:
        raise ValueError("Trình biên dịch không hỗ trợ")
    if not _safe_name(main) or not main.endswith(".tex") or not isinstance(files, list) or len(files) > 400:
        raise ValueError("Yêu cầu không hợp lệ")
    if session is not None and not re.match(r"^[\w:.-]{1,80}$", session):
        raise ValueError("Mã phiên không hợp lệ")

    found = detect_tools()
    if not found.get(engine):
        raise RuntimeError(f"Máy chủ chưa cài {engine} (TeX Live / MiKTeX).")

    dist = found.get("dist", "")
    base = Path(main).stem
    space = _get_workspace(session) if (keep or session) else None
    temp_dir: Optional[Path] = None
    work_dir = space["dir"] if space else Path(tempfile.mkdtemp(prefix="sang-tex-")).resolve()
    if not space:
        temp_dir = work_dir

    def _run_work() -> Dict[str, Any]:
        started = time.monotonic()
        _write_job(work_dir, files)
        if space:
            now = {f.get("name") for f in files if f.get("name")}
            for old in list(space["written"]):
                if old not in now:
                    try:
                        (work_dir / old).unlink(missing_ok=True)
                    except OSError:
                        pass
            space["written"] = now

        limit = 1 if quick else 3
        count = 0
        result: Dict[str, Any] = {"ok": False, "pdf": None, "errors": [], "warnings": [], "log": ""}

        while count < limit:
            before = _aux_state(work_dir, base)
            try:
                (work_dir / f"{base}.pdf").unlink(missing_ok=True)
            except OSError:
                pass
            r = _run_cmd(engine, _engine_args(dist, main, synctex=keep), work_dir)
            count += 1
            result = _read_compile_result(work_dir, base, r)
            if r["timed_out"] or result["errors"]:
                break

            if count == 1:
                aux_path = work_dir / f"{base}.aux"
                if aux_path.is_file() and r"\bibdata{" in aux_path.read_text(encoding="utf-8", errors="ignore"):
                    _run_cmd("bibtex", [base], work_dir, timeout=60.0)
                    limit += 1
                    continue

            if before == _aux_state(work_dir, base) and not RERUN_RE.search(result["log"]):
                break

        if result["errors"]:
            _clear_aux(work_dir, base)

        if space:
            space["at"] = time.time()

        return {
            **result,
            "passes": count,
            "mode": "full",
            "ms": int((time.monotonic() - started) * 1000),
            "job": space["id"] if (space and result["pdf"] and keep) else None,
        }

    try:
        if space:
            with space["lock"]:
                with _compile_sem:
                    return _run_work()
        with _compile_sem:
            return _run_work()
    finally:
        if temp_dir is not None:
            shutil.rmtree(temp_dir, ignore_errors=True)
