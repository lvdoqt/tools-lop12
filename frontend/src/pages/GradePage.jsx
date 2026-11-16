import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Camera,
  CameraOff,
  Upload,
  Download,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
  FileSpreadsheet,
  Trash2,
  Eye,
  Settings,
  FileText,
  RotateCcw,
  Zap,
  Plus,
  Cloud,
  CloudUpload,
  CloudDownload,
  Edit2,
  Check,
  User,
  UserCheck,
  LogOut,
  Users,
  GraduationCap,
  Filter,
} from 'lucide-react';
import { api } from '../api';
import {
  detectCornersOnCanvas,
  playBeepSound,
  playSuccessChime,
  playWarningSound
} from '../lib/omrDetector';
import './GradePage.css';

const STORAGE_AUTH_TEACHER_KEY = 'grade_auth_teacher_v3';
const getTeacherExamStorageKey = (teacherId) => `grade_exams_list_t_${teacherId || 'none'}`;
const getTeacherExamIdStorageKey = (teacherId) => `grade_current_exam_id_t_${teacherId || 'none'}`;

export default function GradePage() {
  const [activeTab, setActiveTab] = useState('scan');

  // Teacher Management State via Supabase
  const [currentTeacher, setCurrentTeacher] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_AUTH_TEACHER_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });

  // Persist current teacher session
  useEffect(() => {
    try {
      if (currentTeacher) {
        localStorage.setItem(STORAGE_AUTH_TEACHER_KEY, JSON.stringify(currentTeacher));
      } else {
        localStorage.removeItem(STORAGE_AUTH_TEACHER_KEY);
      }
    } catch (e) {
      console.warn('Could not save teacher session:', e);
    }
  }, [currentTeacher]);

  // Classes of current teacher
  const teacherClasses = useMemo(() => {
    return currentTeacher?.classes && currentTeacher.classes.length > 0
      ? currentTeacher.classes
      : ['12A1', '12A2', '12A3'];
  }, [currentTeacher]);

  const [selectedClass, setSelectedClass] = useState(() => teacherClasses[0] || '12A1');

  useEffect(() => {
    if (!teacherClasses.includes(selectedClass)) {
      setSelectedClass(teacherClasses[0] || '12A1');
    }
  }, [teacherClasses, selectedClass]);

  // Teacher Modals and Auth State
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState('login'); // 'login' | 'register'
  const [loginCode, setLoginCode] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regCode, setRegCode] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regSubject, setRegSubject] = useState('Toán học');
  const [regSchool, setRegSchool] = useState('');
  const [regClasses, setRegClasses] = useState('12A1, 12A2, 12A3');
  const [authError, setAuthError] = useState(null);
  const [authSuccess, setAuthSuccess] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);

  const [isClassManagerOpen, setIsClassManagerOpen] = useState(false);
  const [newClassInput, setNewClassInput] = useState('');

  // Exams List Management - strictly scoped to current teacher
  const [exams, setExams] = useState(() => {
    try {
      const savedTeacher = localStorage.getItem(STORAGE_AUTH_TEACHER_KEY);
      const parsedTeacher = savedTeacher ? JSON.parse(savedTeacher) : null;
      if (parsedTeacher?.id) {
        const saved = localStorage.getItem(getTeacherExamStorageKey(parsedTeacher.id));
        if (saved) {
          const list = JSON.parse(saved);
          if (Array.isArray(list) && list.length > 0) return list;
        }
      }
    } catch {}
    return [];
  });

  const teacherExams = useMemo(() => {
    if (!currentTeacher) return [];
    return exams;
  }, [exams, currentTeacher]);

  const [currentExamId, setCurrentExamId] = useState(() => {
    try {
      const savedTeacher = localStorage.getItem(STORAGE_AUTH_TEACHER_KEY);
      const parsedTeacher = savedTeacher ? JSON.parse(savedTeacher) : null;
      if (parsedTeacher?.id) {
        const savedId = localStorage.getItem(getTeacherExamIdStorageKey(parsedTeacher.id));
        if (savedId) return savedId;
      }
    } catch {}
    return '';
  });

  // Current active exam object
  const currentExam = useMemo(() => {
    return teacherExams.find(e => e.id === currentExamId) || teacherExams[0] || {
      id: 'default-exam',
      title: `${currentTeacher?.subject || 'Toán'} — Kiểm tra trắc nghiệm 2025`,
      sheet_type: '2025_math',
      teacher_id: currentTeacher?.id,
      teacher_name: currentTeacher?.name,
      config: { maxP1: 12, maxP2: 4, maxP3: 6, teacher_id: currentTeacher?.id, teacher_name: currentTeacher?.name },
      answer_keys: {},
      submissions: [],
      updated_at: new Date().toISOString(),
    };
  }, [teacherExams, currentExamId, currentTeacher]);

  useEffect(() => {
    if (teacherExams.length > 0 && !teacherExams.some(e => e.id === currentExamId)) {
      setCurrentExamId(teacherExams[0].id);
    }
  }, [teacherExams, currentExamId]);

  // Quick edit title state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitleVal, setEditTitleVal] = useState(currentExam.title);

  // Cloud sync status message
  const [cloudStatus, setCloudStatus] = useState(null);

  // Class filter in Gradebook tab
  const [classFilter, setClassFilter] = useState('all');

  // Save exams list to localStorage (scoped to teacher)
  useEffect(() => {
    if (currentTeacher?.id && exams.length > 0) {
      try {
        localStorage.setItem(getTeacherExamStorageKey(currentTeacher.id), JSON.stringify(exams));
        if (currentExamId) {
          localStorage.setItem(getTeacherExamIdStorageKey(currentTeacher.id), currentExamId);
        }
      } catch (e) {
        console.warn('Could not save exams to localStorage:', e);
      }
    }
  }, [exams, currentExamId, currentTeacher?.id]);

  // Load teacher exams from Supabase Cloud
  const loadTeacherExams = async (teacherObj) => {
    const t = teacherObj || currentTeacher;
    if (!t?.id) return;
    setCloudStatus('Đang tải danh sách kỳ thi từ Supabase…');
    try {
      const cloudExams = await api.listExamsCloud(t.id);
      if (cloudExams && cloudExams.length > 0) {
        const normalized = cloudExams.map(ce => ({
          id: ce.id,
          title: ce.title,
          sheet_type: ce.sheet_type || '2025_math',
          teacher_id: t.id,
          teacher_name: t.name,
          config: ce.config || { maxP1: 12, maxP2: 4, maxP3: 6, teacher_id: t.id, teacher_name: t.name },
          answer_keys: ce.answer_keys || {},
          submissions: ce.submissions || [],
          updated_at: ce.updated_at || new Date().toISOString(),
        }));
        setExams(normalized);
        setCurrentExamId(normalized[0].id);
        setCloudStatus(`✓ Đã đồng bộ ${normalized.length} kỳ thi từ Supabase!`);
      } else {
        // Check if local cache exists
        const localSaved = localStorage.getItem(getTeacherExamStorageKey(t.id));
        let list = null;
        try {
          if (localSaved) list = JSON.parse(localSaved);
        } catch {}

        if (Array.isArray(list) && list.length > 0) {
          setExams(list);
          setCurrentExamId(list[0].id);
        } else {
          const starterExam = {
            id: 'exam_' + Date.now(),
            title: `${t.subject || 'Toán'} — Kiểm tra trắc nghiệm 2025`,
            sheet_type: '2025_math',
            teacher_id: t.id,
            teacher_name: t.name,
            config: { maxP1: 12, maxP2: 4, maxP3: 6, teacher_id: t.id, teacher_name: t.name },
            answer_keys: {},
            submissions: [],
            updated_at: new Date().toISOString(),
          };
          setExams([starterExam]);
          setCurrentExamId(starterExam.id);
          api.saveExamCloud(starterExam).catch(() => {});
        }
        setCloudStatus(null);
      }
    } catch (err) {
      console.warn('Error loading exams:', err);
      setCloudStatus(`⚠️ ${err.message}`);
    } finally {
      setTimeout(() => setCloudStatus(null), 3500);
    }
  };

  useEffect(() => {
    if (currentTeacher?.id) {
      loadTeacherExams(currentTeacher);
    }
  }, [currentTeacher?.id]);

  // Update current exam helper
  const updateCurrentExam = (updater) => {
    setExams(prev => prev.map(e => {
      if (e.id === currentExam.id) {
        const updated = typeof updater === 'function' ? updater(e) : { ...e, ...updater };
        return {
          ...updated,
          teacher_id: currentTeacher?.id || updated.teacher_id,
          teacher_name: currentTeacher?.name || updated.teacher_name,
          updated_at: new Date().toISOString()
        };
      }
      return e;
    }));
  };

  // Teacher Auth Handlers
  const handleLoginSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!loginCode.trim()) {
      setAuthError('Vui lòng nhập Mã giáo viên hoặc Email.');
      return;
    }
    if (!loginPassword) {
      setAuthError('Vui lòng nhập Mật khẩu.');
      return;
    }
    try {
      setIsAuthLoading(true);
      setAuthError(null);
      const res = await api.loginTeacher({
        code: loginCode.trim(),
        password: loginPassword,
      });
      if (res.teacher) {
        setCurrentTeacher(res.teacher);
        setSelectedClass(res.teacher.classes?.[0] || '12A1');
        setLoginPassword('');
        setAuthError(null);
        setIsAuthModalOpen(false);
        await loadTeacherExams(res.teacher);
      }
    } catch (err) {
      setAuthError(err.message || 'Đăng nhập không thành công.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!regName.trim()) {
      setAuthError('Vui lòng nhập Họ và tên giáo viên.');
      return;
    }
    if (!regCode.trim()) {
      setAuthError('Vui lòng nhập Mã giáo viên hoặc Email.');
      return;
    }
    if (!regPassword || regPassword.length < 6) {
      setAuthError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }

    try {
      setIsAuthLoading(true);
      setAuthError(null);
      const classList = regClasses
        .split(',')
        .map(c => c.trim().toUpperCase())
        .filter(Boolean);
      const finalClasses = classList.length > 0 ? classList : ['12A1', '12A2'];

      const res = await api.registerTeacher({
        name: regName.trim(),
        code: regCode.trim(),
        password: regPassword,
        subject: regSubject.trim() || 'Toán học',
        school: regSchool.trim(),
        classes: finalClasses,
      });

      if (res.teacher) {
        setAuthSuccess('Đăng ký tài khoản giáo viên thành công!');
        setCurrentTeacher(res.teacher);
        setSelectedClass(finalClasses[0]);
        setRegPassword('');
        setAuthError(null);
        setIsAuthModalOpen(false);
        await loadTeacherExams(res.teacher);
      }
    } catch (err) {
      setAuthError(err.message || 'Đăng ký không thành công.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleLogoutTeacher = () => {
    if (confirm(`Bạn có chắc muốn đăng xuất khỏi tài khoản của "${currentTeacher?.name}"?`)) {
      stopCamera();
      setCurrentTeacher(null);
      setCurrentResult(null);
      setExams([]);
      setLoginPassword('');
      setAuthError(null);
      setAuthSuccess(null);
      setIsAuthModalOpen(false);
    }
  };

  const handleAddClass = async (className) => {
    const clean = className.trim().toUpperCase();
    if (!clean) return;
    if (teacherClasses.includes(clean)) {
      alert(`Lớp ${clean} đã có trong danh sách.`);
      return;
    }
    const updated = [...teacherClasses, clean];
    const updatedTeacher = { ...currentTeacher, classes: updated };
    setCurrentTeacher(updatedTeacher);
    setSelectedClass(clean);
    try {
      await api.updateTeacherClasses(currentTeacher.id, updated);
    } catch (e) {
      console.warn('Could not sync classes to Supabase:', e);
    }
  };

  const handleDeleteClass = async (className) => {
    if (teacherClasses.length <= 1) {
      alert('Phải giữ lại ít nhất 1 lớp trong danh sách.');
      return;
    }
    const subCount = (currentExam.submissions || []).filter(s => (s.class_name || '12A1') === className).length;
    let msg = `Bạn có chắc muốn xóa Lớp ${className}?`;
    if (subCount > 0) {
      msg += `\nLưu ý: Đang có ${subCount} bài thi thuộc lớp này.`;
    }
    if (confirm(msg)) {
      const updated = teacherClasses.filter(c => c !== className);
      const updatedTeacher = { ...currentTeacher, classes: updated };
      setCurrentTeacher(updatedTeacher);
      if (selectedClass === className) {
        setSelectedClass(updated[0]);
      }
      try {
        await api.updateTeacherClasses(currentTeacher.id, updated);
      } catch (e) {
        console.warn('Could not sync classes to Supabase:', e);
      }
    }
  };

  const handleUpdateSubmissionClass = (subId, newClassName) => {
    updateCurrentExam(e => ({
      ...e,
      submissions: (e.submissions || []).map(s => {
        if (s.id === subId) {
          return { ...s, class_name: newClassName };
        }
        return s;
      }),
    }));
  };

  // Create New Exam
  const handleCreateNewExam = () => {
    const title = prompt('Nhập tên kỳ thi / bài kiểm tra mới:', `Bài kiểm tra ${teacherExams.length + 1}`);
    if (!title || !title.trim()) return;

    const newExam = {
      id: 'exam_' + Date.now(),
      title: title.trim(),
      sheet_type: '2025_math',
      teacher_id: currentTeacher?.id,
      teacher_name: currentTeacher?.name,
      config: { maxP1: 12, maxP2: 4, maxP3: 6, teacher_id: currentTeacher?.id, teacher_name: currentTeacher?.name },
      answer_keys: {},
      submissions: [],
      updated_at: new Date().toISOString(),
    };

    setExams(prev => [newExam, ...prev]);
    setCurrentExamId(newExam.id);
    setActiveTab('config');
  };

  // Delete Current Exam
  const handleDeleteCurrentExam = async () => {
    if (teacherExams.length <= 1) {
      alert('Phải giữ lại ít nhất 1 kỳ thi trong hệ thống của thầy/cô.');
      return;
    }
    if (confirm(`Bạn có chắc muốn xóa kỳ thi "${currentExam.title}" và toàn bộ dữ liệu bài chấm của nó?`)) {
      const targetId = currentExam.id;
      const remaining = exams.filter(e => e.id !== targetId);
      setExams(remaining);
      setCurrentExamId(remaining[0]?.id || '');
      if (!targetId.startsWith('exam_')) {
        try {
          await api.deleteExamCloud(targetId);
        } catch (e) {
          console.warn('Could not delete from Supabase:', e);
        }
      }
    }
  };

  // Save / Sync to Supabase Cloud
  const handleSaveToCloud = async () => {
    try {
      setCloudStatus('Đang lưu lên Supabase Cloud…');
      const res = await api.saveExamCloud({
        id: currentExam.id.startsWith('exam_') ? undefined : currentExam.id,
        title: currentExam.title,
        sheet_type: currentExam.sheet_type,
        teacher_id: currentTeacher?.id,
        teacher_name: currentTeacher?.name,
        config: {
          ...currentExam.config,
          teacher_id: currentTeacher?.id,
          teacher_name: currentTeacher?.name,
        },
        answer_keys: currentExam.answer_keys,
        submissions: currentExam.submissions,
      });
      if (res.exam && res.exam.id) {
        updateCurrentExam({ id: res.exam.id, teacher_id: currentTeacher?.id, teacher_name: currentTeacher?.name });
      }
      setCloudStatus('✓ Đã đồng bộ lên Supabase Cloud thành công!');
      setTimeout(() => setCloudStatus(null), 4000);
    } catch (err) {
      setCloudStatus(`⚠️ ${err.message}`);
    }
  };

  // Load / Sync from Supabase Cloud
  const handleLoadFromCloud = async () => {
    if (!currentTeacher?.id) return;
    await loadTeacherExams(currentTeacher);
  };

  // Check if Word Shuffle created answers
  const handleImportFromWordShuffle = () => {
    try {
      const saved = localStorage.getItem('exam_answer_keys_2025');
      if (saved) {
        const keys = JSON.parse(saved);
        const codes = Object.keys(keys);
        if (codes.length > 0) {
          updateCurrentExam({ answer_keys: keys });
          alert(`Đã nạp thành công đáp án của ${codes.length} mã đề từ Trộn đề Word: ${codes.join(', ')}`);
          return;
        }
      }
      alert('Chưa tìm thấy đáp án nào từ phiên Trộn đề Word gần đây.');
    } catch (e) {
      alert(`Lỗi nạp: ${e.message}`);
    }
  };

  // Camera & Scanning State
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const hiddenCanvasRef = useRef(null);
  const stableFramesRef = useRef(0);
  const cooldownRef = useRef(false);
  const isProcessingRef = useRef(false);
  const handleCaptureFrameRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState('environment');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [cameraError, setCameraError] = useState(null);
  const [currentResult, setCurrentResult] = useState(null);
  const [selectedSubForView, setSelectedSubForView] = useState(null);

  // Real-time Auto-Scan State
  const [autoScanEnabled, setAutoScanEnabled] = useState(true);
  const [cornerStatus, setCornerStatus] = useState({ tl: false, tr: false, bl: false, br: false, count: 0 });
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [isShutterFlashing, setIsShutterFlashing] = useState(false);
  const [lastQuickResult, setLastQuickResult] = useState(null);

  const answerKeys = currentExam.answer_keys || {};
  const examCodes = useMemo(() => Object.keys(answerKeys), [answerKeys]);
  const [previewExamCode, setPreviewExamCode] = useState(examCodes[0] || '101');

  // Sync title edit state when exam changes
  useEffect(() => {
    setEditTitleVal(currentExam.title);
    setIsEditingTitle(false);
    if (examCodes.length > 0 && !examCodes.includes(previewExamCode)) {
      setPreviewExamCode(examCodes[0]);
    }
  }, [currentExam.id, currentExam.title, examCodes]);

  // Handle camera lifecycle
  useEffect(() => {
    if (activeTab === 'scan' && !currentResult && cameraEnabled) {
      const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      if (window.isSecureContext || isLocal) {
        startCamera();
      }
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [activeTab, facingMode, currentResult, cameraEnabled]);

  const startCamera = async (overrideFacing) => {
    setIsStartingCamera(true);
    setCameraError(null);
    setErrorMessage(null);

    // Stop existing stream if running
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try { track.stop(); } catch {}
      });
      streamRef.current = null;
    }

    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !isLocal) {
      setCameraActive(false);
      setIsStartingCamera(false);
      setCameraError(
        'Trình duyệt chặn WebRTC trực tiếp khi truy cập qua mạng LAN (HTTP không có SSL). Bạn hãy bấm nút "Chụp ảnh bài thi" màu xanh bên dưới để mở thẳng Camera máy chụp siêu nét và tự động chấm!'
      );
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraActive(false);
      setIsStartingCamera(false);
      setCameraError(
        'Trình duyệt không hỗ trợ WebRTC hoặc quyền truy cập máy ảnh bị chặn. Hãy bấm nút "Chụp ảnh bài thi" để dùng Camera gốc của máy.'
      );
      return;
    }

    const targetFacing = overrideFacing || facingMode;
    const constraintSets = [
      {
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      },
      {
        video: { facingMode: { ideal: targetFacing } },
        audio: false,
      },
      {
        video: { facingMode: targetFacing },
        audio: false,
      },
      {
        video: true,
        audio: false,
      },
    ];

    let stream = null;
    let lastErr = null;

    for (const constraints of constraintSets) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (stream) break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (stream) {
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute('autoplay', 'true');
        videoRef.current.setAttribute('playsinline', 'true');
        videoRef.current.setAttribute('muted', 'true');
        try {
          await videoRef.current.play();
        } catch (e) {
          console.warn('Video play error:', e);
        }
      }
      setCameraActive(true);
      setCameraError(null);
    } else {
      stopCamera();
      let msg = 'Không thể mở Camera trực tiếp: ';
      if (lastErr?.name === 'NotAllowedError' || lastErr?.name === 'PermissionDeniedError') {
        msg += 'Bạn chưa cấp quyền máy ảnh trong trình duyệt. Hãy cho phép quyền hoặc bấm nút "Chụp ảnh bài thi".';
      } else if (lastErr?.name === 'NotFoundError' || lastErr?.name === 'DevicesNotFoundError') {
        msg += 'Không tìm thấy thiết bị camera trên máy.';
      } else if (lastErr?.name === 'NotReadableError' || lastErr?.name === 'TrackStartError') {
        msg += 'Camera đang được ứng dụng khác sử dụng.';
      } else {
        msg += (lastErr?.message || 'Trình duyệt không cho phép.') + ' 👉 Bạn hãy dùng nút "Chụp ảnh bài thi" bên dưới.';
      }
      setCameraError(msg);
    }
    setIsStartingCamera(false);
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try { track.stop(); } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const toggleCameraFacing = () => {
    setFacingMode(prev => (prev === 'environment' ? 'user' : 'environment'));
  };

  // Primary capture handler: if camera stream is active, capture frame; else open native camera input
  const handlePrimaryCapture = () => {
    if (isProcessing) return;
    if (cameraActive) {
      handleCaptureFrame(autoScanEnabled);
    } else {
      cameraInputRef.current?.click();
    }
  };

  // Capture current frame from video and send to OMR engine
  const handleCaptureFrame = async (isAuto = false) => {
    if (!videoRef.current || isProcessingRef.current) return;
    try {
      setIsProcessing(true);
      isProcessingRef.current = true;
      setErrorMessage(null);

      // Trigger camera shutter flash animation
      setIsShutterFlashing(true);
      setTimeout(() => setIsShutterFlashing(false), 220);

      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const base64Data = canvas.toDataURL('image/jpeg', 0.92);
      const res = await api.scanSheet(
        base64Data,
        answerKeys,
        currentExam.config.maxP1,
        currentExam.config.maxP2,
        currentExam.config.maxP3,
        currentExam.sheet_type || '2025_math'
      );

      if (isAuto) {
        // Auto mode: seamlessly save submission, play chime, keep camera alive!
        const newSub = {
          id: Date.now().toString(),
          timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          sbd: res.sbd || 'Chưa rõ',
          exam_code: res.exam_code || 'Chưa rõ',
          class_name: selectedClass || '12A1',
          teacher_id: currentTeacher?.id,
          teacher_name: currentTeacher?.name,
          grading: res.grading,
          uncertain_questions: res.uncertain_questions || [],
          annotated_image: res.annotated_image,
        };

        updateCurrentExam(e => ({
          ...e,
          submissions: [newSub, ...(e.submissions || [])],
        }));

        playSuccessChime();
        setLastQuickResult(newSub);

        // Cooldown 1.5 seconds before allowing next auto-capture
        cooldownRef.current = true;
        setCooldownSeconds(1.5);
        let remain = 1.5;
        const cTimer = setInterval(() => {
          remain -= 0.3;
          if (remain <= 0.05) {
            clearInterval(cTimer);
            cooldownRef.current = false;
            setCooldownSeconds(0);
          } else {
            setCooldownSeconds(+remain.toFixed(1));
          }
        }, 300);
      } else {
        setCurrentResult(res);
        stopCamera();
      }
    } catch (err) {
      playWarningSound();
      setErrorMessage(err.message || 'Lỗi xử lý phiếu chấm. Hãy đảm bảo 4 góc đen nằm trọn trong khung hình.');
      if (isAuto) {
        cooldownRef.current = true;
        setTimeout(() => {
          cooldownRef.current = false;
        }, 1200);
      }
    } finally {
      setIsProcessing(false);
      isProcessingRef.current = false;
    }
  };

  useEffect(() => {
    handleCaptureFrameRef.current = handleCaptureFrame;
  });

  // Real-time Corner Detection Loop
  useEffect(() => {
    if (!cameraActive || !autoScanEnabled || activeTab !== 'scan' || currentResult) {
      setCornerStatus({ tl: false, tr: false, bl: false, br: false, count: 0 });
      stableFramesRef.current = 0;
      return;
    }

    const intervalId = setInterval(() => {
      if (
        isProcessingRef.current ||
        cooldownRef.current ||
        !videoRef.current ||
        !hiddenCanvasRef.current ||
        videoRef.current.readyState < 2
      ) {
        return;
      }

      const res = detectCornersOnCanvas(videoRef.current, hiddenCanvasRef.current);
      setCornerStatus({
        tl: res.tl,
        tr: res.tr,
        bl: res.bl,
        br: res.br,
        count: res.count,
      });

      if (res.allFound) {
        stableFramesRef.current += 1;
        // Require 2 consecutive frames (~280ms) of all 4 corners detected to ensure stability
        if (stableFramesRef.current >= 2) {
          stableFramesRef.current = 0;
          playBeepSound();
          if (handleCaptureFrameRef.current) {
            handleCaptureFrameRef.current(true);
          }
        }
      } else {
        stableFramesRef.current = 0;
      }
    }, 140);

    return () => {
      clearInterval(intervalId);
    };
  }, [cameraActive, autoScanEnabled, activeTab, currentResult]);

  // Upload photo file from disk / camera app
  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setIsProcessing(true);
      setErrorMessage(null);

      const res = await api.scanSheet(
        file,
        answerKeys,
        currentExam.config.maxP1,
        currentExam.config.maxP2,
        currentExam.config.maxP3,
        currentExam.sheet_type || '2025_math'
      );

      setCurrentResult(res);
      stopCamera();
    } catch (err) {
      setErrorMessage(err.message || 'Lỗi xử lý ảnh tải lên. Vui lòng thử lại với ảnh rõ nét hơn.');
    } finally {
      setIsProcessing(false);
      event.target.value = '';
    }
  };

  // Save current result to current exam
  const handleSaveAndNext = () => {
    if (!currentResult) return;

    const newSub = {
      id: Date.now().toString(),
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      sbd: currentResult.sbd || 'Chưa rõ',
      exam_code: currentResult.exam_code || 'Chưa rõ',
      class_name: selectedClass || '12A1',
      teacher_id: currentTeacher?.id,
      teacher_name: currentTeacher?.name,
      grading: currentResult.grading,
      uncertain_questions: currentResult.uncertain_questions || [],
      annotated_image: currentResult.annotated_image,
    };

    updateCurrentExam(e => ({
      ...e,
      submissions: [newSub, ...(e.submissions || [])],
    }));
    setCurrentResult(null);
    setCameraEnabled(true);
  };

  const handleDiscardCurrent = () => {
    setCurrentResult(null);
    setCameraEnabled(true);
  };

  // Import TNMaker Excel
  const handleImportExcel = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setIsProcessing(true);
      const res = await api.importAnswersExcel(file);
      if (res.answer_keys) {
        updateCurrentExam({ answer_keys: res.answer_keys });
        const codes = Object.keys(res.answer_keys);
        if (codes.length > 0) setPreviewExamCode(codes[0]);
        alert(`Đã nạp thành công đáp án cho ${codes.length} mã đề: ${codes.join(', ')}`);
      }
    } catch (err) {
      alert(`Lỗi nạp Excel: ${err.message}`);
    } finally {
      setIsProcessing(false);
      event.target.value = '';
    }
  };

  // Export Gradebook to Excel (supports exporting by class or all classes)
  const handleExportGradebook = async (targetClassName = null) => {
    const subs = currentExam.submissions || [];
    if (subs.length === 0) {
      alert('Chưa có bài chấm nào trong danh sách.');
      return;
    }

    const filteredSubs = targetClassName && targetClassName !== 'all'
      ? subs.filter(s => (s.class_name || '12A1') === targetClassName)
      : subs;

    if (filteredSubs.length === 0) {
      alert(`Chưa có bài chấm nào của lớp ${targetClassName}.`);
      return;
    }

    try {
      setIsProcessing(true);
      const url = await api.exportGradeExcel(
        currentExam.title,
        filteredSubs,
        currentTeacher?.name || 'Giáo viên',
        targetClassName === 'all' ? null : targetClassName
      );
      const link = document.createElement('a');
      link.href = url;
      const classSuffix = targetClassName && targetClassName !== 'all' ? `_Lop_${targetClassName}` : '';
      link.download = `Bang_diem_${currentExam.title.replace(/\s+/g, '_')}${classSuffix}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      alert(`Lỗi xuất Excel: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Delete a submission
  const handleDeleteSubmission = (id) => {
    if (confirm('Bạn có chắc muốn xóa bài chấm này khỏi danh sách?')) {
      updateCurrentExam(e => ({
        ...e,
        submissions: (e.submissions || []).filter(s => s.id !== id),
      }));
    }
  };

  // Clear all submissions for current exam
  const handleClearAllSubmissions = () => {
    if (confirm(`Bạn có chắc muốn xóa toàn bộ bài chấm của kỳ thi "${currentExam.title}"?`)) {
      updateCurrentExam({ submissions: [] });
    }
  };

  // Helpers for sheet template names and PDF files
  const getTemplatePdfFilename = (type) => {
    if (type === 'tndo_a20') return 'TNDO-A20-v2.pdf';
    if (type === 'tndo_a40') return 'TNDO-A40-v2.pdf';
    if (type === 'tndo_3p_2026') return 'TNDO-3P-2026-v3.pdf';
    return 'phieu-cham-2025.pdf';
  };

  const getSheetTypeName = (type) => {
    if (type === 'tndo_a20') return 'TN - DO · A4 20 câu';
    if (type === 'tndo_a40') return 'TN - DO · A4 40 câu';
    if (type === 'tndo_3p_2026') return 'TN - DO 2026 (3 phần)';
    if (type === '2025_full') return 'Bộ GD&ĐT 2025 Đầy đủ';
    return 'Bộ GD&ĐT 2025 Toán';
  };

  // Handle Sheet Type Preset selection
  const handleSheetTypeChange = (type) => {
    if (type === '2025_math') {
      updateCurrentExam({
        sheet_type: type,
        config: { maxP1: 12, maxP2: 4, maxP3: 6 },
      });
    } else if (type === '2025_full') {
      updateCurrentExam({
        sheet_type: type,
        config: { maxP1: 40, maxP2: 8, maxP3: 6 },
      });
    } else if (type === 'tndo_a20') {
      updateCurrentExam({
        sheet_type: type,
        config: { maxP1: 20, maxP2: 0, maxP3: 0 },
      });
    } else if (type === 'tndo_a40') {
      updateCurrentExam({
        sheet_type: type,
        config: { maxP1: 40, maxP2: 0, maxP3: 0 },
      });
    } else if (type === 'tndo_3p_2026') {
      updateCurrentExam({
        sheet_type: type,
        config: { maxP1: 40, maxP2: 8, maxP3: 6 },
      });
    } else {
      updateCurrentExam({ sheet_type: type });
    }
  };

  // URL for Sample Excel template based on current config
  const sampleExcelUrl = useMemo(() => {
    const codes = examCodes.length > 0 ? examCodes.join(',') : '101,102,103,104';
    return api.getSampleExcelUrl(
      currentExam.config.maxP1,
      currentExam.config.maxP2,
      currentExam.config.maxP3,
      codes
    );
  }, [currentExam.config, examCodes]);

  // Statistics calculated for current class filter
  const submissions = currentExam.submissions || [];
  const filteredSubmissions = useMemo(() => {
    if (classFilter === 'all') return submissions;
    return submissions.filter(s => (s.class_name || '12A1') === classFilter);
  }, [submissions, classFilter]);

  const stats = useMemo(() => {
    if (filteredSubmissions.length === 0) return { total: 0, avg: 0, max: 0, min: 0 };
    const scores = filteredSubmissions.map(s => s.grading?.total_score || 0);
    const sum = scores.reduce((a, b) => a + b, 0);
    return {
      total: filteredSubmissions.length,
      avg: (sum / filteredSubmissions.length).toFixed(2),
      max: Math.max(...scores).toFixed(2),
      min: Math.min(...scores).toFixed(2),
    };
  }, [filteredSubmissions]);

  if (!currentTeacher) {
    return (
      <main className="main-content">
        <div className="grade-page">
          <header className="grade-header">
            <div className="grade-title-group">
              <h1>
                Chấm trắc nghiệm <span className="grade-badge-2025">2025</span>
              </h1>
              <p className="grade-subtitle">
                Hệ thống chấm phiếu trắc nghiệm chuẩn Bộ GD&ĐT 2025 — Quản lý qua Supabase
              </p>
            </div>
          </header>

          <div className="grade-auth-portal">
            <div className="auth-portal-header">
              <div className="auth-portal-icon">
                <UserCheck size={30} />
              </div>
              <h2>Cổng Giáo viên Chấm thi</h2>
              <p>
                Đăng nhập hoặc đăng ký tài khoản Giáo viên trên Supabase để bắt đầu chấm bài.
                Đề thi, đáp án, phiếu chấm và các lớp học được lưu trữ riêng biệt và bảo mật cho từng thầy/cô.
              </p>
            </div>

            <div className="auth-tab-switch">
              <button
                type="button"
                className={`auth-tab-btn ${authTab === 'login' ? 'active' : ''}`}
                onClick={() => { setAuthTab('login'); setAuthError(null); setAuthSuccess(null); }}
              >
                <User size={16} /> Đăng nhập
              </button>
              <button
                type="button"
                className={`auth-tab-btn ${authTab === 'register' ? 'active' : ''}`}
                onClick={() => { setAuthTab('register'); setAuthError(null); setAuthSuccess(null); }}
              >
                <Plus size={16} /> Đăng ký giáo viên mới
              </button>
            </div>

            {authError && (
              <div className="auth-alert-error">
                <AlertTriangle size={18} />
                <span>{authError}</span>
              </div>
            )}

            {authSuccess && (
              <div className="auth-alert-success">
                <CheckCircle size={18} />
                <span>{authSuccess}</span>
              </div>
            )}

            {authTab === 'login' ? (
              <form className="auth-body" onSubmit={handleLoginSubmit}>
                <div className="auth-field">
                  <label className="auth-form-label">Mã giáo viên hoặc Email: *</label>
                  <input
                    type="text"
                    placeholder="VD: namnv hoặc thaynam@school.edu.vn"
                    value={loginCode}
                    onChange={e => setLoginCode(e.target.value)}
                    required
                    className="auth-input"
                    autoFocus
                  />
                </div>

                <div className="auth-field">
                  <label className="auth-form-label">Mật khẩu: *</label>
                  <input
                    type="password"
                    placeholder="Nhập mật khẩu"
                    value={loginPassword}
                    onChange={e => setLoginPassword(e.target.value)}
                    required
                    className="auth-input"
                  />
                </div>

                <div className="auth-actions">
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={isAuthLoading}
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    {isAuthLoading ? (
                      <>
                        <RefreshCw size={16} className="spin" /> Đang kết nối Supabase…
                      </>
                    ) : (
                      <>
                        <UserCheck size={16} /> Đăng nhập & Vào chấm thi
                      </>
                    )}
                  </button>
                </div>

                <div className="auth-divider"><span>Chưa có tài khoản?</span></div>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => { setAuthTab('register'); setAuthError(null); setAuthSuccess(null); }}
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <Plus size={16} /> Tạo tài khoản Giáo viên mới
                </button>
              </form>
            ) : (
              <form className="auth-body" onSubmit={handleRegisterSubmit}>
                <div className="auth-field">
                  <label className="auth-form-label">Họ và tên giáo viên: *</label>
                  <input
                    type="text"
                    placeholder="VD: Thầy Nguyễn Văn Nam"
                    value={regName}
                    onChange={e => setRegName(e.target.value)}
                    required
                    className="auth-input"
                    autoFocus
                  />
                </div>

                <div className="auth-form-row">
                  <div className="auth-field" style={{ flex: 1 }}>
                    <label className="auth-form-label">Mã GV / Email đăng nhập: *</label>
                    <input
                      type="text"
                      placeholder="VD: namnv hoặc nam@gmail.com"
                      value={regCode}
                      onChange={e => setRegCode(e.target.value)}
                      required
                      className="auth-input"
                    />
                  </div>
                  <div className="auth-field" style={{ flex: 1 }}>
                    <label className="auth-form-label">Mật khẩu (≥ 6 ký tự): *</label>
                    <input
                      type="password"
                      placeholder="Nhập mật khẩu"
                      value={regPassword}
                      onChange={e => setRegPassword(e.target.value)}
                      required
                      minLength={6}
                      className="auth-input"
                    />
                  </div>
                </div>

                <div className="auth-form-row">
                  <div className="auth-field" style={{ flex: 1 }}>
                    <label className="auth-form-label">Môn giảng dạy:</label>
                    <input
                      type="text"
                      placeholder="VD: Toán học, Vật lí..."
                      value={regSubject}
                      onChange={e => setRegSubject(e.target.value)}
                      className="auth-input"
                    />
                  </div>
                  <div className="auth-field" style={{ flex: 1 }}>
                    <label className="auth-form-label">Trường / Đơn vị:</label>
                    <input
                      type="text"
                      placeholder="VD: THPT Chuyên..."
                      value={regSchool}
                      onChange={e => setRegSchool(e.target.value)}
                      className="auth-input"
                    />
                  </div>
                </div>

                <div className="auth-field">
                  <label className="auth-form-label">
                    Danh sách lớp phụ trách (phân cách bằng dấu phẩy): *
                  </label>
                  <input
                    type="text"
                    placeholder="VD: 12A1, 12A2, 12A3"
                    value={regClasses}
                    onChange={e => setRegClasses(e.target.value)}
                    required
                    className="auth-input"
                  />
                  <span className="auth-help-text">
                    💡 Dữ liệu bài thi sẽ được phân chia và lưu trữ theo từng lớp học này.
                  </span>
                </div>

                <div className="auth-actions">
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={isAuthLoading}
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    {isAuthLoading ? (
                      <>
                        <RefreshCw size={16} className="spin" /> Đang đăng ký với Supabase…
                      </>
                    ) : (
                      <>
                        <Check size={16} /> Đăng ký & Bắt đầu chấm thi
                      </>
                    )}
                  </button>
                </div>

                <div className="auth-divider"><span>Đã có tài khoản?</span></div>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => { setAuthTab('login'); setAuthError(null); setAuthSuccess(null); }}
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <User size={16} /> Quay lại Đăng nhập
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="main-content">
      <div className="grade-page">
        {/* Header */}
        <header className="grade-header">
          <div className="grade-title-group">
            <h1>
              Chấm trắc nghiệm <span className="grade-badge-2025">2025</span>
            </h1>
            <p className="grade-subtitle">
              Chấm phiếu trả lời trắc nghiệm chuẩn Bộ GD&ĐT từ năm 2025 qua camera điện thoại
            </p>
          </div>

          <div className="grade-top-actions">
            <a
              href={api.getTemplatePdfUrl(currentExam.sheet_type || '2025_math')}
              download={getTemplatePdfFilename(currentExam.sheet_type)}
              className="btn-secondary"
              title="Tải phiếu in mẫu chuẩn PDF cho kỳ thi này"
            >
              <Download size={16} />
              In phiếu PDF ({getSheetTypeName(currentExam.sheet_type)})
            </a>
          </div>
        </header>

        {/* ======================================================== */}
        {/* TEACHER PROFILE BAR */}
        {/* ======================================================== */}
        <div className="teacher-profile-bar">
          <div className="teacher-info-group">
            <div className="teacher-avatar">
              <UserCheck size={22} />
            </div>
            <div className="teacher-text">
              <div className="teacher-name-row">
                <span className="teacher-role-tag">Giáo viên:</span>
                <strong className="teacher-name">{currentTeacher?.name || 'Chưa đăng nhập'}</strong>
                <span className="teacher-subject-tag">{currentTeacher?.subject || 'Toán học'}</span>
                {currentTeacher?.school && (
                  <span className="teacher-school-tag">({currentTeacher.school})</span>
                )}
                {currentTeacher?.code && (
                  <span className="teacher-school-tag" style={{ color: '#0284c7' }}>[@{currentTeacher.code}]</span>
                )}
              </div>
              <div className="teacher-classes-row">
                <span className="classes-label"><GraduationCap size={15} /> Lớp của GV:</span>
                <div className="teacher-classes-pills">
                  {teacherClasses.map(c => {
                    const count = submissions.filter(s => (s.class_name || '12A1') === c).length;
                    return (
                      <span
                        key={c}
                        className={`class-chip ${selectedClass === c ? 'active-chip' : ''}`}
                        onClick={() => setSelectedClass(c)}
                        title={`Bấm để chọn chấm nhanh cho Lớp ${c} (${count} bài)`}
                      >
                        Lớp {c} ({count})
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="teacher-actions">
            <button
              type="button"
              className="btn-secondary teacher-btn-manage-class"
              onClick={() => setIsClassManagerOpen(true)}
              title="Thêm, xóa danh sách lớp phụ trách"
            >
              <Users size={16} />
              Quản lý Lớp ({teacherClasses.length})
            </button>
            <button
              type="button"
              className="btn-secondary teacher-btn-switch"
              onClick={() => {
                setAuthTab('login');
                setAuthError(null);
                setAuthSuccess(null);
                setIsAuthModalOpen(true);
              }}
              title="Đổi tài khoản giáo viên"
            >
              <User size={16} />
              Đổi tài khoản
            </button>
            <button
              type="button"
              className="btn-secondary teacher-btn-logout"
              onClick={handleLogoutTeacher}
              title="Đăng xuất khỏi hệ thống"
              style={{ color: '#ef4444' }}
            >
              <LogOut size={16} />
              Đăng xuất
            </button>
          </div>
        </div>

        {/* ======================================================== */}
        {/* EXAM / KT SELECTOR BAR (QUẢN LÝ NHIỀU KỲ THI CỦA GIÁO VIÊN) */}
        {/* ======================================================== */}
        <div className="exam-selector-bar">
          <div className="exam-select-group">
            <span className="exam-select-label">Kỳ thi / KT:</span>
            {isEditingTitle ? (
              <div style={{ display: 'flex', gap: '0.35rem', flex: 1 }}>
                <input
                  type="text"
                  value={editTitleVal}
                  onChange={e => setEditTitleVal(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '0.4rem 0.6rem',
                    border: '1px solid #0284c7',
                    borderRadius: '0.4rem',
                    fontWeight: 700,
                  }}
                  autoFocus
                />
                <button
                  className="btn-primary"
                  style={{ padding: '0.4rem 0.7rem' }}
                  onClick={() => {
                    if (editTitleVal.trim()) {
                      updateCurrentExam({ title: editTitleVal.trim() });
                    }
                    setIsEditingTitle(false);
                  }}
                  title="Lưu tên"
                >
                  <Check size={16} />
                </button>
              </div>
            ) : (
              <select
                className="exam-dropdown"
                value={currentExamId}
                onChange={e => setCurrentExamId(e.target.value)}
              >
                {teacherExams.map(ex => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.submissions?.length || 0} bài)
                  </option>
                ))}
              </select>
            )}

            {!isEditingTitle && (
              <button
                className="btn-secondary"
                style={{ padding: '0.45rem', minWidth: '32px' }}
                onClick={() => {
                  setEditTitleVal(currentExam.title);
                  setIsEditingTitle(true);
                }}
                title="Đổi tên kỳ thi"
              >
                <Edit2 size={15} />
              </button>
            )}
          </div>

          {/* Exam Actions */}
          <div className="exam-selector-actions">
            <button
              className="btn-primary"
              onClick={handleCreateNewExam}
              title="Tạo kỳ thi mới"
            >
              <Plus size={16} />
              Kỳ thi mới
            </button>

            <button
              className="btn-secondary"
              onClick={handleSaveToCloud}
              title="Lưu kỳ thi hiện tại lên Supabase Cloud"
            >
              <CloudUpload size={16} />
              Lưu Cloud
            </button>

            <button
              className="btn-secondary"
              onClick={handleLoadFromCloud}
              title="Đồng bộ danh sách kỳ thi từ Supabase Cloud"
            >
              <CloudDownload size={16} />
              Đồng bộ Cloud
            </button>

            {teacherExams.length > 1 && (
              <button
                className="btn-danger"
                onClick={handleDeleteCurrentExam}
                title="Xóa kỳ thi này"
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Cloud Status Toast / Banner */}
        {cloudStatus && (
          <div
            className="uncertain-alert"
            style={{
              marginBottom: '1rem',
              backgroundColor: cloudStatus.startsWith('✓') ? '#f0fdf4' : '#fffbeb',
              borderColor: cloudStatus.startsWith('✓') ? '#bbf7d0' : '#fef3c7',
              color: cloudStatus.startsWith('✓') ? '#166534' : '#92400e',
            }}
          >
            <Cloud size={16} />
            <div>{cloudStatus}</div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="grade-tabs">
          <button
            className={`grade-tab-btn ${activeTab === 'scan' ? 'active' : ''}`}
            onClick={() => setActiveTab('scan')}
          >
            <Camera size={18} />
            Quét chấm bài
          </button>
          <button
            className={`grade-tab-btn ${activeTab === 'gradebook' ? 'active' : ''}`}
            onClick={() => setActiveTab('gradebook')}
          >
            <FileSpreadsheet size={18} />
            Bảng điểm ({submissions.length})
          </button>
          <button
            className={`grade-tab-btn ${activeTab === 'config' ? 'active' : ''}`}
            onClick={() => setActiveTab('config')}
          >
            <Settings size={18} />
            Đáp án & Cài đặt
          </button>
        </div>

        {/* ======================================================== */}
        {/* TAB 1: SCANNER VIEW */}
        {/* ======================================================== */}
        {activeTab === 'scan' && (
          <div className="scanner-container">
            {/* Thanh chọn lớp đang chấm của giáo viên */}
            <div className="class-scanner-bar">
              <div className="class-scanner-left">
                <span className="class-scanner-label">
                  <GraduationCap size={18} color="#0284c7" />
                  <strong>Lớp đang chấm:</strong>
                </span>
                <select
                  className="class-scanner-select"
                  value={selectedClass}
                  onChange={e => setSelectedClass(e.target.value)}
                >
                  {teacherClasses.map(c => {
                    const count = submissions.filter(s => (s.class_name || '12A1') === c).length;
                    return (
                      <option key={c} value={c}>
                        Lớp {c} ({count} bài đã chấm)
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  className="btn-quick-add-class"
                  onClick={() => {
                    const val = prompt('Nhập tên lớp mới (VD: 12A4, 11B2...):');
                    if (val && val.trim()) {
                      handleAddClass(val.trim());
                    }
                  }}
                  title="Thêm nhanh một lớp mới"
                >
                  <Plus size={14} /> Thêm lớp
                </button>
              </div>

              <div className="class-scanner-badges">
                <span className="class-badge-item class-badge-active">
                  Lớp <strong>{selectedClass}</strong>: <strong>{submissions.filter(s => (s.class_name || '12A1') === selectedClass).length}</strong> bài
                </span>
                <span className="class-badge-item class-badge-total">
                  Tổng kỳ thi: <strong>{submissions.length}</strong> bài
                </span>
              </div>
            </div>

            {/* Viewport or Current Result */}
            {!currentResult ? (
              <div className="viewport-card">
                <div className="viewport-screen">
                  {/* Video luồng camera trực tiếp: luôn mounted trong DOM để videoRef không bị null */}
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="viewport-video"
                    style={{ display: cameraActive ? 'block' : 'none' }}
                  />
                  {cameraActive && <div className="scanner-laser" />}

                  {!cameraActive && (
                    <div className="camera-capture-box">
                      <div className="camera-box-inner">
                        <div className="camera-box-badge">
                          <Camera size={18} />
                          <span>Khung Chụp: {getSheetTypeName(currentExam.sheet_type)}</span>
                        </div>

                        {/* Ô Chụp Ảnh Chính (Nút to nổi bật mở Camera điện thoại) */}
                        <button
                          type="button"
                          className="btn-trigger-camera-main"
                          onClick={() => cameraInputRef.current?.click()}
                          title="Bấm để mở Camera chụp ảnh phiếu chấm"
                        >
                          <div className="btn-camera-icon-wrap">
                            <Camera size={36} />
                          </div>
                          <div className="btn-camera-text-wrap">
                            <span className="btn-camera-title">📸 Bấm vào đây để Chụp ảnh bài thi</span>
                            <span className="btn-camera-desc">Mở Camera điện thoại chụp cực nét & tự động chấm ngay</span>
                          </div>
                        </button>

                        {/* Nút phụ: Thư viện & Thử bật camera trực tiếp */}
                        <div className="camera-box-secondary-row">
                          <button
                            type="button"
                            className="btn-secondary-action"
                            onClick={() => galleryInputRef.current?.click()}
                            title="Chọn file ảnh phiếu đã chụp sẵn trong máy"
                          >
                            <Upload size={16} />
                            Chọn ảnh từ thư viện
                          </button>

                          <button
                            type="button"
                            className="btn-secondary-action"
                            onClick={() => {
                              setCameraEnabled(true);
                              startCamera();
                            }}
                            disabled={isStartingCamera}
                            title="Thử kích hoạt luồng camera trực tiếp trong trình duyệt"
                          >
                            {isStartingCamera ? (
                              <>
                                <RefreshCw size={16} className="spin" />
                                Đang kết nối…
                              </>
                            ) : (
                              <>
                                <RotateCcw size={16} />
                                Bật Camera trực tiếp
                              </>
                            )}
                          </button>
                        </div>

                        {/* Thông báo lý do nếu camera trực tiếp không mở được */}
                        {cameraError && (
                          <div className="camera-warning-box">
                            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                            <div>{cameraError}</div>
                          </div>
                        )}

                        <div className="camera-tip-pill">
                          💡 Mẹo: Hướng camera thẳng góc, lấy trọn <strong>4 ô vuông đen ở 4 góc</strong> của phiếu để đạt độ chuẩn xác 100%.
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Shutter Flash Animation */}
                  {isShutterFlashing && <div className="camera-shutter-flash" />}

                  {/* Hidden Canvas for real-time client-side corner detection */}
                  <canvas ref={hiddenCanvasRef} style={{ display: 'none' }} />

                  {/* 4 Corner Reticle Alignment Guide — HIỂN THỊ ĐÈN TRẠNG THÁI TỪNG GÓC */}
                  <div className={`viewport-reticle ${cornerStatus.count === 4 ? 'reticle-all-matched' : ''}`}>
                    <div className={`reticle-corner reticle-tl ${cornerStatus.tl ? 'detected' : ''}`}>
                      {cornerStatus.tl && <span className="corner-dot-pulse" />}
                    </div>
                    <div className={`reticle-corner reticle-tr ${cornerStatus.tr ? 'detected' : ''}`}>
                      {cornerStatus.tr && <span className="corner-dot-pulse" />}
                    </div>
                    <div className={`reticle-corner reticle-bl ${cornerStatus.bl ? 'detected' : ''}`}>
                      {cornerStatus.bl && <span className="corner-dot-pulse" />}
                    </div>
                    <div className={`reticle-corner reticle-br ${cornerStatus.br ? 'detected' : ''}`}>
                      {cornerStatus.br && <span className="corner-dot-pulse" />}
                    </div>

                    <div className={`reticle-guide-text ${cornerStatus.count === 4 ? 'guide-matched' : ''}`}>
                      {cooldownSeconds > 0 ? (
                        <span className="guide-cooldown">
                          ⏳ Đã chấm xong! Sẵn sàng phiếu kế tiếp ({cooldownSeconds}s)…
                        </span>
                      ) : isProcessing ? (
                        <span className="guide-processing" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                          <RefreshCw size={14} className="spin" /> Đang chấm điểm…
                        </span>
                      ) : autoScanEnabled ? (
                        cornerStatus.count === 4 ? (
                          <span className="guide-success">
                            🟢 ĐÃ NHẬN ĐỦ 4 GÓC — ĐANG TỰ ĐỘNG CHỤP!
                          </span>
                        ) : cornerStatus.count > 0 ? (
                          <span className="guide-partial">
                            🔍 Đã nhận {cornerStatus.count}/4 góc (Căn đều 4 góc khung)
                          </span>
                        ) : (
                          <span>
                            ⚡ Tự động chấm: Đưa 4 góc đen của phiếu vào khung
                          </span>
                        )
                      ) : (
                        <span>
                          Khung quét phiếu: {getSheetTypeName(currentExam.sheet_type)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Hidden File Inputs */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileUpload}
                  style={{ display: 'none' }}
                  disabled={isProcessing}
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  style={{ display: 'none' }}
                  disabled={isProcessing}
                />

                {/* Camera Controls Bar */}
                <div className="viewport-controls">
                  {cameraActive ? (
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                      <button
                        className="btn-icon-secondary"
                        onClick={toggleCameraFacing}
                        title="Đổi camera trước / sau"
                      >
                        <RotateCcw size={20} />
                      </button>
                      <button
                        className="btn-icon-secondary"
                        onClick={() => {
                          setCameraEnabled(false);
                          stopCamera();
                        }}
                        title="Tắt Camera trực tiếp (dùng nút chụp ảnh)"
                      >
                        <CameraOff size={20} />
                      </button>
                    </div>
                  ) : (
                    <button
                      className="btn-icon-secondary"
                      onClick={() => {
                        setCameraEnabled(true);
                        startCamera();
                      }}
                      disabled={isStartingCamera}
                      title="Bật Camera trực tiếp (WebRTC)"
                    >
                      {isStartingCamera ? (
                        <RefreshCw size={20} className="spin" />
                      ) : (
                        <RotateCcw size={20} />
                      )}
                    </button>
                  )}

                  {/* Nút bật tắt Tự động chụp */}
                  <button
                    type="button"
                    className={`btn-auto-toggle ${autoScanEnabled ? 'active' : ''}`}
                    onClick={() => setAutoScanEnabled(prev => !prev)}
                    title={autoScanEnabled ? 'Chế độ Tự động quét đang BẬT: Khi nhận đủ 4 góc sẽ tự chụp & chấm ngay' : 'Bật chế độ Tự động chụp khi nhận đủ 4 góc'}
                  >
                    <Zap size={16} />
                    <span>{autoScanEnabled ? 'Auto Scan: BẬT' : 'Auto Scan: TẮT'}</span>
                  </button>

                  <button
                    className="btn-capture-big"
                    onClick={handlePrimaryCapture}
                    disabled={isProcessing}
                    title={cameraActive ? 'Chụp ngay hoặc để camera tự động chụp khi thấy 4 góc' : 'Mở máy ảnh chụp và chấm bài ngay'}
                  >
                    {isProcessing ? (
                      <>
                        <RefreshCw size={20} className="spin" />
                        Đang chấm…
                      </>
                    ) : cameraActive ? (
                      autoScanEnabled ? (
                        <>
                          <Zap size={20} />
                          {cornerStatus.count === 4 ? '🟢 Đang chụp…' : 'Chụp ngay'}
                        </>
                      ) : (
                        <>
                          <Camera size={20} />
                          Chụp & Chấm
                        </>
                      )
                    ) : (
                      <>
                        <Camera size={22} />
                        📸 Mở Camera chụp & chấm
                      </>
                    )}
                  </button>

                  <button
                    className="btn-icon-secondary"
                    onClick={() => galleryInputRef.current?.click()}
                    title="Chọn ảnh từ thư viện máy"
                    disabled={isProcessing}
                  >
                    <Upload size={20} />
                  </button>
                </div>

                {/* Quick Result Floating Bar (Khi tự động chấm bài thành công) */}
                {lastQuickResult && (
                  <div className="quick-result-floating-bar">
                    <div className="quick-result-left">
                      <div className="quick-result-score-badge">
                        <CheckCircle size={18} color="#4ade80" />
                        <span className="quick-result-score-val">{lastQuickResult.grading?.total_score}đ</span>
                      </div>
                      <div className="quick-result-info">
                        <div className="quick-result-title">
                          <strong>SBD:</strong> {lastQuickResult.sbd} • <strong>Mã đề:</strong> {lastQuickResult.exam_code} • <span className="badge-result-class">Lớp {lastQuickResult.class_name || selectedClass}</span>
                        </div>
                        <div className="quick-result-stats">
                          {currentExam.config.maxP2 === 0 && currentExam.config.maxP3 === 0 ? (
                            <span>Đúng {lastQuickResult.grading?.part1_results?.filter(r => r.is_correct).length || 0}/{currentExam.config.maxP1} câu</span>
                          ) : (
                            <span>P1: {lastQuickResult.grading?.part1_score}đ | P2: {lastQuickResult.grading?.part2_score}đ | P3: {lastQuickResult.grading?.part3_score}đ</span>
                          )}
                          <span className="quick-result-count"> • Đã lưu bài thứ <strong>{submissions.length}</strong></span>
                        </div>
                      </div>
                    </div>
                    <div className="quick-result-actions">
                      <button
                        type="button"
                        className="btn-quick-view"
                        onClick={() => setSelectedSubForView(lastQuickResult)}
                        title="Xem ảnh chi tiết phiếu đã chấm"
                      >
                        <Eye size={15} /> Xem ảnh
                      </button>
                      <button
                        type="button"
                        className="btn-quick-close"
                        onClick={() => setLastQuickResult(null)}
                        title="Đóng thông báo"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Scanned Result Card */
              <div className="result-card">
                <div className="result-score-banner">
                  <div className="score-main">
                    <span className="score-label">Điểm số bài thi</span>
                    <span className="score-value">
                      {currentResult.grading?.total_score} <small style={{ fontSize: '1rem', color: '#64748b' }}>/ 10.0</small>
                    </span>
                  </div>
                  <CheckCircle size={36} color="#16a34a" />
                </div>

                {/* SBD & Mã Đề */}
                <div className="id-chips">
                  <div className="id-chip">
                    <div className="id-chip-label">Số báo danh (SBD)</div>
                    <div className="id-chip-value">{currentResult.sbd || 'Chưa rõ'}</div>
                  </div>
                  <div className="id-chip">
                    <div className="id-chip-label">Mã đề thi</div>
                    <div className="id-chip-value">{currentResult.exam_code || 'Chưa rõ'}</div>
                  </div>
                </div>

                {/* Chọn lớp gán bài thi khi chấm thủ công */}
                <div className="manual-review-class-bar">
                  <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <GraduationCap size={16} color="#0284c7" /> Gán vào Lớp:
                  </span>
                  <select
                    className="inline-class-select"
                    style={{ fontSize: '0.9rem', padding: '0.35rem 0.65rem' }}
                    value={selectedClass}
                    onChange={e => setSelectedClass(e.target.value)}
                  >
                    {teacherClasses.map(c => (
                      <option key={c} value={c}>Lớp {c}</option>
                    ))}
                  </select>
                </div>

                {/* Score Breakdown */}
                {currentExam.config.maxP2 === 0 && currentExam.config.maxP3 === 0 ? (
                  <div className="score-breakdown">
                    <div className="breakdown-item">
                      <span>Điểm trắc nghiệm</span>
                      <strong>{currentResult.grading?.part1_score} đ</strong>
                    </div>
                    <div className="breakdown-item">
                      <span>Số câu đúng</span>
                      <strong>
                        {currentResult.grading?.part1_results?.filter(r => r.is_correct).length || 0} / {currentResult.grading?.part1_results?.length || currentExam.config.maxP1}
                      </strong>
                    </div>
                    <div className="breakdown-item">
                      <span>Tỷ lệ đạt</span>
                      <strong>
                        {(
                          ((currentResult.grading?.part1_results?.filter(r => r.is_correct).length || 0) /
                            Math.max(1, currentResult.grading?.part1_results?.length || currentExam.config.maxP1)) *
                          100
                        ).toFixed(0)}%
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="score-breakdown">
                    <div className="breakdown-item">
                      <span>Phần I (MCQ)</span>
                      <strong>{currentResult.grading?.part1_score} đ</strong>
                    </div>
                    <div className="breakdown-item">
                      <span>Phần II (Đ/S)</span>
                      <strong>{currentResult.grading?.part2_score} đ</strong>
                    </div>
                    <div className="breakdown-item">
                      <span>Phần III (Điền số)</span>
                      <strong>{currentResult.grading?.part3_score} đ</strong>
                    </div>
                  </div>
                )}

                {/* Uncertain Questions Notice */}
                {currentResult.uncertain_questions && currentResult.uncertain_questions.length > 0 && (
                  <div className="uncertain-alert">
                    <AlertTriangle size={18} />
                    <div>
                      <strong>Cần xem lại: </strong>
                      {currentResult.uncertain_questions.join(', ')} (học sinh tô mờ hoặc tô 2 ô).
                    </div>
                  </div>
                )}

                {/* Annotated Sheet Image */}
                {currentResult.annotated_image && (
                  <div className="overlay-preview-container">
                    <img
                      src={currentResult.annotated_image}
                      alt="Phiếu đã chấm"
                      className="overlay-preview-img"
                    />
                  </div>
                )}

                {/* Action Buttons */}
                <div className="result-actions">
                  <button className="btn-save-next" onClick={handleSaveAndNext}>
                    <CheckCircle size={18} />
                    Lưu & Chấm tiếp bài sau
                  </button>
                  <button className="btn-secondary" onClick={handleDiscardCurrent}>
                    Hủy bài này / Chụp lại
                  </button>
                </div>
              </div>
            )}

            {/* Side Info Box */}
            <div className="info-sidebar">
              {/* Thống kê nhanh tiến độ chấm trực tiếp */}
              <div className="config-box" style={{ background: '#f8fafc', borderColor: '#cbd5e1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <h3 style={{ margin: 0, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <CheckCircle size={16} color="#16a34a" />
                    Đã chấm: <strong>{submissions.length} bài</strong>
                  </h3>
                  <button
                    className="btn-secondary"
                    style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}
                    onClick={() => setActiveTab('gradebook')}
                  >
                    Xem bảng điểm
                  </button>
                </div>

                {submissions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.825rem', color: '#64748b' }}>
                    Chưa có bài nào. Đưa phiếu vào camera để hệ thống tự động quét và chấm điểm.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.5rem' }}>
                    {submissions.slice(0, 4).map((sub, idx) => (
                      <div
                        key={sub.id || idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: '#ffffff',
                          padding: '0.35rem 0.6rem',
                          borderRadius: '0.4rem',
                          border: '1px solid #e2e8f0',
                          fontSize: '0.825rem',
                        }}
                      >
                        <div>
                          <strong>SBD {sub.sbd}</strong> • Mã {sub.exam_code}
                          <span style={{ color: '#94a3b8', marginLeft: '0.4rem', fontSize: '0.75rem' }}>{sub.timestamp}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontWeight: 800, color: '#16a34a', fontSize: '0.95rem' }}>
                            {sub.grading?.total_score}đ
                          </span>
                          <button
                            className="btn-icon-secondary"
                            style={{ padding: '0.2rem', minWidth: '24px', minHeight: '24px' }}
                            onClick={() => setSelectedSubForView(sub)}
                            title="Xem chi tiết phiếu này"
                          >
                            <Eye size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="config-box">
                <h3><Zap size={18} color="#0284c7" /> Hướng dẫn tự động chấm</h3>
                <ol style={{ fontSize: '0.875rem', paddingLeft: '1.25rem', lineHeight: '1.6', color: '#475569', margin: 0 }}>
                  <li>Giữ nguyên chế độ <strong>Auto Scan: BẬT</strong>.</li>
                  <li>Hướng camera vào phiếu, để <strong>4 góc đen</strong> nằm trong 4 góc khung ngắm.</li>
                  <li>Khi cả 4 góc chuyển sang <strong>XANH LÁ (🟢)</strong>, máy sẽ tự phát tiếng <strong>Bíp</strong>, tự chụp và chấm điểm.</li>
                  <li>Bài chấm được tự lưu ngay $\rightarrow$ Đặt phiếu kế tiếp vào để chấm liên tục cả xấp bài!</li>
                </ol>
              </div>

              {errorMessage && (
                <div className="uncertain-alert" style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#b91c1c' }}>
                  <AlertTriangle size={18} />
                  <div>{errorMessage}</div>
                </div>
              )}

              {/* Status info */}
              <div className="config-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Mã đề đang có đáp án:</span>
                  <span style={{ fontWeight: 700, color: '#0f172a' }}>
                    {examCodes.length > 0 ? examCodes.join(', ') : 'Chưa nạp'}
                  </span>
                </div>
                {examCodes.length === 0 && (
                  <p style={{ fontSize: '0.8rem', color: '#f59e0b', margin: '0.5rem 0 0' }}>
                    Chưa có file đáp án! Vui lòng sang tab <strong>Đáp án & Cài đặt</strong> để tải file mẫu Excel hoặc nạp đáp án.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 2: GRADEBOOK */}
        {/* ======================================================== */}
        {activeTab === 'gradebook' && (
          <div className="gradebook-card">
            {/* Thanh bộ lọc theo Lớp */}
            <div className="gradebook-class-filter-bar">
              <span className="class-filter-label">
                <Filter size={16} color="#0284c7" /> Lọc theo lớp:
              </span>
              <div className="class-filter-pills">
                <button
                  type="button"
                  className={`class-filter-pill ${classFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setClassFilter('all')}
                >
                  Tất cả các lớp ({submissions.length})
                </button>
                {teacherClasses.map(c => {
                  const count = submissions.filter(s => (s.class_name || '12A1') === c).length;
                  return (
                    <button
                      key={c}
                      type="button"
                      className={`class-filter-pill ${classFilter === c ? 'active' : ''}`}
                      onClick={() => setClassFilter(c)}
                    >
                      Lớp {c} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Stats Bar */}
            <div className="gradebook-stats">
              <div className="stat-box">
                <div className="stat-val">{stats.total}</div>
                <div className="stat-lbl">
                  {classFilter === 'all' ? 'Tổng bài đã chấm' : `Bài chấm Lớp ${classFilter}`}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-val">{stats.avg}</div>
                <div className="stat-lbl">Điểm trung bình</div>
              </div>
              <div className="stat-box">
                <div className="stat-val">{stats.max}</div>
                <div className="stat-lbl">Điểm cao nhất</div>
              </div>
              <div className="stat-box">
                <div className="stat-val">{stats.min}</div>
                <div className="stat-lbl">Điểm thấp nhất</div>
              </div>
            </div>

            {/* Actions Bar */}
            <div className="gradebook-actions-bar">
              <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '1.05rem' }}>
                Kỳ thi: {currentExam.title}
                {classFilter !== 'all' && (
                  <span style={{ color: '#0284c7', marginLeft: '0.5rem', fontWeight: 600 }}>
                    (Đang lọc Lớp {classFilter}: {filteredSubmissions.length} bài)
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {classFilter !== 'all' ? (
                  <>
                    <button
                      className="btn-primary"
                      onClick={() => handleExportGradebook(classFilter)}
                      disabled={filteredSubmissions.length === 0 || isProcessing}
                      title={`Xuất riêng bảng điểm cho Lớp ${classFilter}`}
                    >
                      <Download size={16} />
                      Xuất Excel Lớp {classFilter} ({filteredSubmissions.length})
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => handleExportGradebook('all')}
                      disabled={submissions.length === 0 || isProcessing}
                      title="Xuất bảng điểm tất cả các lớp của giáo viên này"
                    >
                      <Download size={16} />
                      Xuất tất cả ({submissions.length})
                    </button>
                  </>
                ) : (
                  <button
                    className="btn-primary"
                    onClick={() => handleExportGradebook('all')}
                    disabled={submissions.length === 0 || isProcessing}
                    title="Xuất bảng điểm tất cả các lớp (tách từng Sheet theo Lớp)"
                  >
                    <Download size={16} />
                    Xuất Excel bảng điểm ({submissions.length} bài)
                  </button>
                )}

                {submissions.length > 0 && (
                  <button className="btn-danger" onClick={handleClearAllSubmissions}>
                    <Trash2 size={16} />
                    Xóa tất cả bài chấm
                  </button>
                )}
              </div>
            </div>

            {/* Submissions Table */}
            {filteredSubmissions.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#94a3b8' }}>
                <FileSpreadsheet size={48} style={{ margin: '0 auto 1rem', opacity: 0.4 }} />
                <p>
                  {classFilter === 'all'
                    ? 'Chưa có bài chấm nào cho kỳ thi này. Hãy chuyển sang tab Quét chấm bài để bắt đầu chấm.'
                    : `Chưa có bài chấm nào của Lớp ${classFilter}. Hãy chọn lớp này trong tab Quét chấm bài để chấm tiếp.`}
                </p>
              </div>
            ) : (
              <div className="grade-table-wrap">
                <table className="grade-table">
                  <thead>
                    <tr>
                      <th>STT</th>
                      <th>Lớp</th>
                      <th>Giờ chấm</th>
                      <th>Số báo danh</th>
                      <th>Mã đề</th>
                      <th>Phần I</th>
                      <th>Phần II</th>
                      <th>Phần III</th>
                      <th>Tổng điểm</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSubmissions.map((sub, idx) => (
                      <tr key={sub.id} className={sub.uncertain_questions?.length > 0 ? 'has-warning' : ''}>
                        <td>{idx + 1}</td>
                        <td>
                          <select
                            className="inline-class-select"
                            value={sub.class_name || '12A1'}
                            onChange={e => handleUpdateSubmissionClass(sub.id, e.target.value)}
                            title="Bấm để đổi lớp cho bài thi này"
                          >
                            {teacherClasses.map(c => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </td>
                        <td>{sub.timestamp}</td>
                        <td style={{ fontWeight: 700, fontFamily: 'monospace' }}>{sub.sbd}</td>
                        <td style={{ fontFamily: 'monospace' }}>{sub.exam_code}</td>
                        <td>{sub.grading?.part1_score?.toFixed(2)}</td>
                        <td>{sub.grading?.part2_score?.toFixed(2)}</td>
                        <td>{sub.grading?.part3_score?.toFixed(2)}</td>
                        <td style={{ fontWeight: 800, color: '#166534', fontSize: '1.05rem' }}>
                          {sub.grading?.total_score?.toFixed(2)}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'center' }}>
                            {sub.annotated_image && (
                              <button
                                className="btn-icon-secondary"
                                style={{ background: '#e2e8f0', color: '#0f172a', width: '32px', height: '32px' }}
                                onClick={() => setSelectedSubForView(sub)}
                                title="Xem lại ảnh bài thi đã chấm"
                              >
                                <Eye size={16} />
                              </button>
                            )}
                            <button
                              className="btn-icon-secondary"
                              style={{ background: '#fee2e2', color: '#dc2626', width: '32px', height: '32px' }}
                              onClick={() => handleDeleteSubmission(sub.id)}
                              title="Xóa bài này"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Modal View Scanned Image */}
            {selectedSubForView && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  backgroundColor: 'rgba(0,0,0,0.75)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 9999,
                  padding: '1rem',
                }}
                onClick={() => setSelectedSubForView(null)}
              >
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '1rem',
                    maxWidth: '800px',
                    width: '100%',
                    maxHeight: '90vh',
                    overflow: 'auto',
                    padding: '1rem',
                  }}
                  onClick={e => e.stopPropagation()}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                    <h3 style={{ margin: 0 }}>
                      SBD: {selectedSubForView.sbd} | Điểm: {selectedSubForView.grading?.total_score}
                    </h3>
                    <button className="btn-secondary" onClick={() => setSelectedSubForView(null)}>
                      Đóng
                    </button>
                  </div>
                  <img
                    src={selectedSubForView.annotated_image}
                    alt="Phiếu chấm"
                    style={{ width: '100%', height: 'auto', borderRadius: '0.5rem' }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 3: CONFIG & ANSWER KEYS (ĐÁP ÁN - CÀI ĐẶT) */}
        {/* ======================================================== */}
        {activeTab === 'config' && (
          <div className="config-card">
            {/* 1. Tên kỳ thi & Loại phiếu */}
            <div className="config-box">
              <h3><Settings size={18} color="#0284c7" /> 1. Cài đặt loại phiếu & số câu từng phần</h3>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>
                    Tên kỳ thi / Bài kiểm tra:
                  </label>
                  <input
                    type="text"
                    value={currentExam.title}
                    onChange={e => updateCurrentExam({ title: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 600 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>
                    Mẫu phiếu trả lời:
                  </label>
                  <select
                    value={currentExam.sheet_type || '2025_math'}
                    onChange={e => handleSheetTypeChange(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 600 }}
                  >
                    <option value="2025_math">Phiếu chuẩn Bộ GD&ĐT 2025 — Môn Toán (12 - 4 - 6 câu)</option>
                    <option value="2025_full">Phiếu chuẩn Bộ GD&ĐT 2025 — Đầy đủ (40 - 8 - 6 câu)</option>
                    <option value="tndo_a20">Phiếu TN - DO · A4 20 câu (20 câu trắc nghiệm A,B,C,D - SBD 6 số - MDT 3 số)</option>
                    <option value="tndo_a40">Phiếu TN - DO · A4 40 câu (40 câu trắc nghiệm A,B,C,D - SBD 6 số - MDT 3 số)</option>
                    <option value="tndo_3p_2026">Phiếu TN - DO 2026 — Chuẩn 3 phần (40 MCQ + 8 Đ/S + 6 Điền số)</option>
                    <option value="custom">Phiếu 2025 — Tùy chỉnh số câu theo ý muốn</option>
                  </select>
                </div>
              </div>

              {/* Thông tin chi tiết về loại phiếu đã chọn */}
              <div
                style={{
                  marginTop: '0.85rem',
                  padding: '0.75rem 1rem',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '0.5rem',
                  fontSize: '0.85rem',
                  color: '#334155',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <strong>Đặc tính mẫu phiếu: </strong>
                  {currentExam.sheet_type === 'tndo_a20' && 'Khổ A4 · 20 câu trắc nghiệm · SBD 6 số (0-9) · Mã đề 3 số (0-9). Điểm: 0.5 đ/câu.'}
                  {currentExam.sheet_type === 'tndo_a40' && 'Khổ A4 · 40 câu trắc nghiệm · SBD 6 số (0-9) · Mã đề 3 số (0-9). Điểm: 0.25 đ/câu.'}
                  {currentExam.sheet_type === 'tndo_3p_2026' && 'Khổ A4 · Cấu trúc 3 phần chuẩn 2026: 40 MCQ + 8 Đúng/Sai + 6 Trả lời ngắn. SBD 8 số, Mã đề 4 số.'}
                  {(currentExam.sheet_type === '2025_math' || currentExam.sheet_type === '2025_full' || currentExam.sheet_type === '2025_standard' || currentExam.sheet_type === 'custom') &&
                    'Phiếu chuẩn Bộ GD&ĐT 2025 (phieu-cham-2025.pdf) · SBD 8 số, Mã đề 4 số · 3 phần thi.'}
                </div>
                <a
                  href={api.getTemplatePdfUrl(currentExam.sheet_type || '2025_math')}
                  download={getTemplatePdfFilename(currentExam.sheet_type)}
                  className="btn-secondary"
                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Download size={14} />
                  Tải file in PDF mẫu phiếu này
                </a>
              </div>

              {/* Number of questions per part (Selectable) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.35rem' }}>
                    Phần I: Số câu trắc nghiệm (A,B,C,D)
                  </label>
                  <select
                    value={currentExam.config.maxP1}
                    onChange={e => updateCurrentExam(ex => ({
                      ...ex,
                      config: { ...ex.config, maxP1: Number(e.target.value) },
                    }))}
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1' }}
                  >
                    {[5, 10, 12, 15, 20, 25, 30, 35, 40].map(n => (
                      <option key={n} value={n}>{n} câu {n === 12 ? '(Toán 2025)' : n === 20 ? '(Chuẩn A20)' : n === 40 ? '(Chuẩn A40/2026)' : ''}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.35rem' }}>
                    Phần II: Số câu Đúng/Sai (a,b,c,d)
                  </label>
                  <select
                    value={currentExam.config.maxP2}
                    onChange={e => updateCurrentExam(ex => ({
                      ...ex,
                      config: { ...ex.config, maxP2: Number(e.target.value) },
                    }))}
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1' }}
                  >
                    <option value={0}>0 câu (Phiếu A20, A40 hoặc không có P.II)</option>
                    <option value={2}>2 câu</option>
                    <option value={4}>4 câu (Chuẩn môn Toán)</option>
                    <option value={6}>6 câu</option>
                    <option value={8}>8 câu (Tối đa cả phiếu)</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.35rem' }}>
                    Phần III: Số câu trả lời ngắn (điền số)
                  </label>
                  <select
                    value={currentExam.config.maxP3}
                    onChange={e => updateCurrentExam(ex => ({
                      ...ex,
                      config: { ...ex.config, maxP3: Number(e.target.value) },
                    }))}
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1' }}
                  >
                    <option value={0}>0 câu (Phiếu A20, A40 hoặc không có P.III)</option>
                    <option value={2}>2 câu</option>
                    <option value={4}>4 câu</option>
                    <option value={6}>6 câu (Chuẩn môn Toán / Tối đa)</option>
                  </select>
                </div>
              </div>

              <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: '#16a34a', fontWeight: 600 }}>
                ✓ Tổng bài thi hiện tại: {currentExam.config.maxP1} câu Phần I + {currentExam.config.maxP2} câu Phần II + {currentExam.config.maxP3} câu Phần III.
              </div>
            </div>

            {/* 2. File mẫu Excel & Upload đáp án */}
            <div className="config-box">
              <h3><FileSpreadsheet size={18} color="#16a34a" /> 2. Quản lý File đáp án Excel TNMaker</h3>
              <p className="config-desc">
                Tải file mẫu Excel đã được định dạng sẵn đúng số câu ở trên, điền hoặc sửa đáp án theo các mã đề, sau đó nạp file lên hệ thống.
              </p>

              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <a
                  href={sampleExcelUrl}
                  download="Mau_dap_an_TNMaker_2025.xlsx"
                  className="btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  <Download size={16} />
                  Tải file mẫu Excel đáp án (.xlsx)
                </a>

                <label className="btn-primary" style={{ cursor: 'pointer' }}>
                  <Upload size={16} />
                  Nạp file Excel đáp án
                  <input
                    type="file"
                    accept=".xlsx, .xls"
                    onChange={handleImportExcel}
                    style={{ display: 'none' }}
                  />
                </label>

                <button className="btn-secondary" onClick={handleImportFromWordShuffle}>
                  <Zap size={16} color="#eab308" />
                  Lấy từ Trộn đề Word
                </button>
              </div>
            </div>

            {/* 3. Xem đáp án các mã đề */}
            <div className="config-box">
              <h3><FileText size={18} color="#7c3aed" /> 3. Đáp án các mã đề của kỳ thi này</h3>
              {examCodes.length === 0 ? (
                <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
                  Chưa có mã đề nào được nạp cho kỳ thi này. Hãy tải file mẫu Excel ở trên, sửa đáp án rồi nạp lên.
                </p>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '1rem' }}>
                    <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>Chọn mã đề:</span>
                    <select
                      value={previewExamCode}
                      onChange={e => setPreviewExamCode(e.target.value)}
                      style={{ padding: '0.4rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', fontWeight: 700 }}
                    >
                      {examCodes.map(code => (
                        <option key={code} value={code}>
                          Mã đề {code}
                        </option>
                      ))}
                    </select>
                  </div>

                  {answerKeys[previewExamCode] && (
                    <div style={{ fontSize: '0.875rem' }}>
                      <p><strong>Phần I ({Object.keys(answerKeys[previewExamCode].part1 || {}).length} câu):</strong></p>
                      <div className="key-pill-grid">
                        {Object.entries(answerKeys[previewExamCode].part1 || {}).map(([q, ans]) => (
                          <span key={q} className="key-pill">
                            {q}:{ans}
                          </span>
                        ))}
                      </div>

                      <p style={{ marginTop: '0.75rem' }}><strong>Phần II ({Object.keys(answerKeys[previewExamCode].part2 || {}).length} câu):</strong></p>
                      <div className="key-pill-grid">
                        {Object.entries(answerKeys[previewExamCode].part2 || {}).map(([q, ans]) => (
                          <span key={q} className="key-pill">
                            C{q}:{typeof ans === 'object' ? Object.values(ans).join('') : ans}
                          </span>
                        ))}
                      </div>

                      <p style={{ marginTop: '0.75rem' }}><strong>Phần III ({Object.keys(answerKeys[previewExamCode].part3 || {}).length} câu):</strong></p>
                      <div className="key-pill-grid">
                        {Object.entries(answerKeys[previewExamCode].part3 || {}).map(([q, ans]) => (
                          <span key={q} className="key-pill">
                            C{q}:{ans}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* MODAL 1: TEACHER LOGIN / REGISTER */}
        {/* ======================================================== */}
        {isAuthModalOpen && (
          <div
            className="grade-modal-overlay"
            onClick={() => currentTeacher && setIsAuthModalOpen(false)}
          >
            <div className="grade-modal-card" onClick={e => e.stopPropagation()}>
              <div className="grade-modal-header">
                <div className="grade-modal-title">
                  <UserCheck size={22} color="#0284c7" />
                  <h3>Tài khoản Giáo viên (Supabase)</h3>
                </div>
                {currentTeacher && (
                  <button
                    type="button"
                    className="btn-modal-close"
                    onClick={() => setIsAuthModalOpen(false)}
                    title="Đóng"
                  >
                    ✕
                  </button>
                )}
              </div>

              <p className="grade-modal-desc">
                Đăng nhập tài khoản giáo viên để lưu và quản lý kết quả chấm thi theo từng lớp của thầy/cô, dễ dàng xuất bảng điểm Excel và đồng bộ đám mây Supabase.
              </p>

              {/* Tab Switch: Đăng nhập vs Đăng ký */}
              <div className="auth-tab-switch">
                <button
                  type="button"
                  className={`auth-tab-btn ${authTab === 'login' ? 'active' : ''}`}
                  onClick={() => { setAuthTab('login'); setAuthError(null); setAuthSuccess(null); }}
                >
                  <User size={16} /> Đăng nhập
                </button>
                <button
                  type="button"
                  className={`auth-tab-btn ${authTab === 'register' ? 'active' : ''}`}
                  onClick={() => { setAuthTab('register'); setAuthError(null); setAuthSuccess(null); }}
                >
                  <Plus size={16} /> Đăng ký giáo viên mới
                </button>
              </div>

              {authError && (
                <div className="auth-alert-error" style={{ marginBottom: '1rem' }}>
                  <AlertTriangle size={18} />
                  <span>{authError}</span>
                </div>
              )}

              {authSuccess && (
                <div className="auth-alert-success" style={{ marginBottom: '1rem' }}>
                  <CheckCircle size={18} />
                  <span>{authSuccess}</span>
                </div>
              )}

              {authTab === 'login' && (
                <form className="auth-body" onSubmit={handleLoginSubmit}>
                  <div className="auth-field">
                    <label className="auth-form-label">Mã giáo viên hoặc Email: *</label>
                    <input
                      type="text"
                      placeholder="VD: namnv hoặc thaynam@school.edu.vn"
                      value={loginCode}
                      onChange={e => setLoginCode(e.target.value)}
                      required
                      className="auth-input"
                      autoFocus
                    />
                  </div>

                  <div className="auth-field">
                    <label className="auth-form-label">Mật khẩu: *</label>
                    <input
                      type="password"
                      placeholder="Nhập mật khẩu"
                      value={loginPassword}
                      onChange={e => setLoginPassword(e.target.value)}
                      required
                      className="auth-input"
                    />
                  </div>

                  <div className="auth-actions">
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={isAuthLoading}
                      style={{ flex: 1, justifyContent: 'center' }}
                    >
                      {isAuthLoading ? (
                        <>
                          <RefreshCw size={16} className="spin" /> Đang đăng nhập…
                        </>
                      ) : (
                        <>
                          <UserCheck size={16} /> Đăng nhập & Vào chấm
                        </>
                      )}
                    </button>
                    {currentTeacher && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setIsAuthModalOpen(false)}
                      >
                        Đóng
                      </button>
                    )}
                  </div>
                </form>
              )}

              {authTab === 'register' && (
                <form className="auth-body" onSubmit={handleRegisterSubmit}>
                  <div className="auth-field">
                    <label className="auth-form-label">Họ và tên giáo viên: *</label>
                    <input
                      type="text"
                      placeholder="VD: Thầy Nguyễn Văn Nam"
                      value={regName}
                      onChange={e => setRegName(e.target.value)}
                      required
                      className="auth-input"
                      autoFocus
                    />
                  </div>

                  <div className="auth-form-row">
                    <div className="auth-field" style={{ flex: 1 }}>
                      <label className="auth-form-label">Mã GV / Email: *</label>
                      <input
                        type="text"
                        placeholder="VD: namnv hoặc nam@gmail.com"
                        value={regCode}
                        onChange={e => setRegCode(e.target.value)}
                        required
                        className="auth-input"
                      />
                    </div>
                    <div className="auth-field" style={{ flex: 1 }}>
                      <label className="auth-form-label">Mật khẩu (≥ 6 ký tự): *</label>
                      <input
                        type="password"
                        placeholder="Nhập mật khẩu"
                        value={regPassword}
                        onChange={e => setRegPassword(e.target.value)}
                        required
                        minLength={6}
                        className="auth-input"
                      />
                    </div>
                  </div>

                  <div className="auth-form-row">
                    <div className="auth-field" style={{ flex: 1 }}>
                      <label className="auth-form-label">Môn giảng dạy:</label>
                      <input
                        type="text"
                        placeholder="VD: Toán học, Vật lí..."
                        value={regSubject}
                        onChange={e => setRegSubject(e.target.value)}
                        className="auth-input"
                      />
                    </div>
                    <div className="auth-field" style={{ flex: 1 }}>
                      <label className="auth-form-label">Trường / Đơn vị:</label>
                      <input
                        type="text"
                        placeholder="VD: THPT Chuyên..."
                        value={regSchool}
                        onChange={e => setRegSchool(e.target.value)}
                        className="auth-input"
                      />
                    </div>
                  </div>

                  <div className="auth-field">
                    <label className="auth-form-label">
                      Danh sách lớp phụ trách (phân cách bằng dấu phẩy): *
                    </label>
                    <input
                      type="text"
                      placeholder="VD: 12A1, 12A2, 12A3"
                      value={regClasses}
                      onChange={e => setRegClasses(e.target.value)}
                      required
                      className="auth-input"
                    />
                    <span className="auth-help-text">
                      💡 Bài chấm sau khi quét sẽ được tự động lưu theo từng lớp này.
                    </span>
                  </div>

                  <div className="auth-actions">
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={isAuthLoading}
                      style={{ flex: 1, justifyContent: 'center' }}
                    >
                      {isAuthLoading ? (
                        <>
                          <RefreshCw size={16} className="spin" /> Đang đăng ký…
                        </>
                      ) : (
                        <>
                          <Check size={16} /> Đăng ký & Bắt đầu chấm thi
                        </>
                      )}
                    </button>
                    {currentTeacher && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setIsAuthModalOpen(false)}
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* MODAL 2: CLASS MANAGEMENT */}
        {/* ======================================================== */}
        {isClassManagerOpen && (
          <div
            className="grade-modal-overlay"
            onClick={() => setIsClassManagerOpen(false)}
          >
            <div className="grade-modal-card" onClick={e => e.stopPropagation()}>
              <div className="grade-modal-header">
                <div className="grade-modal-title">
                  <Users size={22} color="#0284c7" />
                  <h3>Quản lý danh sách lớp — {currentTeacher?.name}</h3>
                </div>
                <button
                  type="button"
                  className="btn-modal-close"
                  onClick={() => setIsClassManagerOpen(false)}
                  title="Đóng"
                >
                  ✕
                </button>
              </div>

              <p className="grade-modal-desc">
                Thêm hoặc xóa các lớp giảng dạy. Bài chấm của học sinh sẽ được lưu trữ phân loại theo từng lớp này.
              </p>

              {/* Form thêm lớp mới */}
              <form
                className="class-add-form"
                onSubmit={e => {
                  e.preventDefault();
                  if (newClassInput.trim()) {
                    handleAddClass(newClassInput.trim());
                    setNewClassInput('');
                  }
                }}
              >
                <input
                  type="text"
                  className="auth-input"
                  placeholder="Nhập tên lớp mới (VD: 12A4, 11B2...)"
                  value={newClassInput}
                  onChange={e => setNewClassInput(e.target.value)}
                />
                <button type="submit" className="btn-primary" style={{ whiteSpace: 'nowrap' }}>
                  <Plus size={16} /> Thêm lớp
                </button>
              </form>

              {/* Danh sách lớp hiện tại */}
              <div className="class-manager-list">
                <label className="auth-form-label">
                  Danh sách lớp hiện có ({teacherClasses.length} lớp):
                </label>
                {teacherClasses.map(c => {
                  const count = submissions.filter(s => (s.class_name || '12A1') === c).length;
                  return (
                    <div key={c} className="class-manager-item">
                      <div className="class-manager-item-left">
                        <GraduationCap size={18} color="#0284c7" />
                        <strong>Lớp {c}</strong>
                        <span className="class-manager-sub-count">
                          {count > 0 ? `(${count} bài thi đã chấm)` : '(Chưa có bài chấm)'}
                        </span>
                      </div>
                      <div className="class-manager-item-actions">
                        <button
                          type="button"
                          className="btn-danger"
                          style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}
                          onClick={() => handleDeleteClass(c)}
                          disabled={teacherClasses.length <= 1}
                          title="Xóa lớp này"
                        >
                          <Trash2 size={14} /> Xóa
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setIsClassManagerOpen(false)}
                >
                  Hoàn tất & Đóng
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
