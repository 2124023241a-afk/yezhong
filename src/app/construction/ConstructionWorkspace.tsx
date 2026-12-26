import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Banknote, Building2, Calendar, Camera, Check, ClipboardCheck,
  ClipboardList, Download, Factory, FileText, Image as ImageIcon, Pencil, Plus,
  Printer, Save, Send, ShieldCheck, Trash2, Type, Upload, Users, Wrench, X,
} from "lucide-react";
import type {
  ConstructionCostCategory,
  ConstructionCostDocument,
  ConstructionInspection,
  ConstructionLog,
  ConstructionPhase,
  ConstructionPhoto,
  ConstructionProject,
  PhotoCategory,
} from "../../lib/construction/types";
import { CONSTRUCTION_COST_CATEGORIES, PHOTO_CATEGORIES, WEATHERS, newProjectId } from "../../lib/construction/types";
import {
  loadCostsAsync, loadInspectionsAsync, loadLogsAsync, loadPhasesAsync, loadPhotosAsync, loadProjectsAsync,
  resizeImage, saveCostsAsync, saveInspectionsAsync, saveLogsAsync, savePhasesAsync, savePhotosAsync, saveProjectsAsync,
} from "../../lib/construction/storage";
import { useAppLocale } from "../../components/useAppLocale";
import { useToast } from "../../components/useToast";
import { boardById } from "../../config/boards";
import { BOARD_TRIAL_LIMIT, boardTrialRemaining, countActiveBoardRecords, trialFull } from "../../config/boards";
import { useBilling } from "../../components/BillingContext";
import BetaTrialBanner from "../../components/BetaTrialBanner";
import BoardSaveStatus from "../../components/BoardSaveStatus";
import OnboardStrip from "../../components/OnboardStrip";
import RecycleBin from "../../components/RecycleBin";
import ModalShell from "../../components/ModalShell";
import { applyBlackboard } from "../../lib/construction/blackboard";
import { isHeaderRow, parseBoardCsv, pick, pickNum } from "../../lib/boardCsv";
import { useDebouncedPersist } from "../../lib/useDebouncedPersist";
import type { PersistStatus } from "../../lib/useDebouncedPersist";
import { pushToLedger } from "../../lib/invoice/crossBoard";
import BoardOcrButton from "../../components/BoardOcrButton";
import { appendOcrNote, buildOcrAuditNote, mapConstructionCostOcr } from "../../lib/boardOcrMapping";

type Tab = "overview" | "photos" | "logs" | "phases" | "inspections" | "costs";

const CATEGORY_LABELS: Record<PhotoCategory, string> = {
  progress: "進捗写真",
  safety: "安全巡視",
  quality: "品質管理",
  other: "その他",
};

const CATEGORY_COLORS: Record<PhotoCategory, string> = {
  progress: "#2f6fed",
  safety: "#d97706",
  quality: "#16a34a",
  other: "#6b7280",
};

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function downloadCsv(filename: string, content: string) {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function csvCell(v: string | number): string {
  const s = String(v);
  const safe = /^[=+@]/.test(s) || /^-(?![0-9])/.test(s) ? "'" + s : s;
  return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

interface Props {
  onOpenCreator?: () => void;
}

export default function ConstructionWorkspace({ onOpenCreator }: Props) {
  const { t } = useAppLocale();
  const { toast } = useToast();
  const { boardEntitlements } = useBilling();

  const [projects, setProjects] = useState<ConstructionProject[]>([]);
  const [photos, setPhotos] = useState<ConstructionPhoto[]>([]);
  const [logs, setLogs] = useState<ConstructionLog[]>([]);
  const [phases, setPhases] = useState<ConstructionPhase[]>([]);
  const [inspections, setInspections] = useState<ConstructionInspection[]>([]);
  const [costs, setCosts] = useState<ConstructionCostDocument[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [persistStatuses, setPersistStatuses] = useState<Record<string, PersistStatus>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("overview");

  const [projectModal, setProjectModal] = useState(false);
  const [photoModal, setPhotoModal] = useState(false);
  const [logModal, setLogModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recycleOpen, setRecycleOpen] = useState(false);

  // 工程表・検査
  const [phaseModal, setPhaseModal] = useState(false);
  const [phName, setPhName] = useState("");
  const [phStart, setPhStart] = useState("");
  const [phEnd, setPhEnd] = useState("");
  const [insModal, setInsModal] = useState(false);
  const [insDate, setInsDate] = useState(todayStr());
  const [insItem, setInsItem] = useState("");
  const [insResult, setInsResult] = useState<"ok" | "ng">("ok");
  const [insNote, setInsNote] = useState("");
  const [costModal, setCostModal] = useState(false);
  const [editCostId, setEditCostId] = useState<string | null>(null);
  const [costVendor, setCostVendor] = useState("");
  const [costDate, setCostDate] = useState(todayStr());
  const [costAmount, setCostAmount] = useState("");
  const [costCategory, setCostCategory] = useState<ConstructionCostCategory>("material");
  const [costInvoiceNumber, setCostInvoiceNumber] = useState("");
  const [costRegistrationNumber, setCostRegistrationNumber] = useState("");
  const [costTaxRate, setCostTaxRate] = useState("");
  const [costNote, setCostNote] = useState("");
  const [bbOpen, setBbOpen] = useState(false);
  const [bbPhotoId, setBbPhotoId] = useState<string | null>(null);
  const [bbName, setBbName] = useState("");
  const [bbDate, setBbDate] = useState(todayStr());
  const [bbSite, setBbSite] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const resetCostForm = () => {
    setEditCostId(null);
    setCostVendor("");
    setCostDate(todayStr());
    setCostAmount("");
    setCostCategory("material");
    setCostInvoiceNumber("");
    setCostRegistrationNumber("");
    setCostTaxRate("");
    setCostNote("");
  };

  // ---- form states ----
  const [pName, setPName] = useState("");
  const [pSite, setPSite] = useState("");
  const [pClient, setPClient] = useState("");
  const [pStart, setPStart] = useState("");
  const [pEnd, setPEnd] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [pAmount, setPAmount] = useState("");
  const [pCost, setPCost] = useState("");
  const [pStatus, setPStatus] = useState<"preparing" | "active" | "done">("preparing");
  const [statusFilter, setStatusFilter] = useState<"all" | "preparing" | "active" | "done">("all");
  const [pushSelected, setPushSelected] = useState<Set<string>>(new Set());
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [editProjectId, setEditProjectId] = useState<string | null>(null);

  const updatePersistStatus = useCallback((key: string, status: PersistStatus) => {
    setPersistStatuses((current) => current[key] === status ? current : { ...current, [key]: status });
  }, []);

  const [phTitle, setPhTitle] = useState("");
  const [phCat, setPhCat] = useState<PhotoCategory>("progress");
  const [phNote, setPhNote] = useState("");
  const [phDate, setPhDate] = useState(todayStr());

  const [lgDate, setLgDate] = useState(todayStr());
  const [lgWeather, setLgWeather] = useState(WEATHERS[0]);
  const [lgWork, setLgWork] = useState("");
  const [lgWorkers, setLgWorkers] = useState("1");
  const [lgMachines, setLgMachines] = useState("");
  const [lgNotes, setLgNotes] = useState("");

  const hasBoardAccess = boardEntitlements.includes("construction");
  const trialUsed = useMemo(
    () => countActiveBoardRecords(projects, photos, logs, phases, inspections, costs),
    [projects, photos, logs, phases, inspections, costs]
  );

  // ---- load ----
  useEffect(() => {
    let alive = true;
    Promise.all([loadProjectsAsync(), loadPhotosAsync(), loadLogsAsync(), loadPhasesAsync(), loadInspectionsAsync(), loadCostsAsync()])
      .then(([p, ph, lg, phs, ins, cost]) => {
        if (!alive) return;
        setProjects(p);
        setPhotos(ph);
        setLogs(lg);
        setPhases(phs);
        setInspections(ins);
        setCosts(cost);
        setLoaded(true);
      })
      .catch(() => {
        if (!alive) return;
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // ---- persist (per-collection debounce + flush on unmount) ----
  const saveProjects = useCallback((p: ConstructionProject[]) => {
    return saveProjectsAsync(p);
  }, []);
  const savePhotos = useCallback((p: ConstructionPhoto[]) => {
    return savePhotosAsync(p);
  }, []);
  const saveLogs = useCallback((l: ConstructionLog[]) => {
    return saveLogsAsync(l);
  }, []);
  const savePhases = useCallback((p: ConstructionPhase[]) => {
    return savePhasesAsync(p);
  }, []);
  const saveInspections = useCallback((i: ConstructionInspection[]) => {
    return saveInspectionsAsync(i);
  }, []);
  const saveCosts = useCallback((c: ConstructionCostDocument[]) => {
    return saveCostsAsync(c);
  }, []);

  const retryProjects = useDebouncedPersist(loaded, projects, saveProjects, 120, (status) => updatePersistStatus("projects", status));
  const retryPhotos = useDebouncedPersist(loaded, photos, savePhotos, 120, (status) => updatePersistStatus("photos", status));
  const retryLogs = useDebouncedPersist(loaded, logs, saveLogs, 120, (status) => updatePersistStatus("logs", status));
  const retryPhases = useDebouncedPersist(loaded, phases, savePhases, 120, (status) => updatePersistStatus("phases", status));
  const retryInspections = useDebouncedPersist(loaded, inspections, saveInspections, 120, (status) => updatePersistStatus("inspections", status));
  const retryCosts = useDebouncedPersist(loaded, costs, saveCosts, 120, (status) => updatePersistStatus("costs", status));

  const retryFailedSaves = () => {
    if (persistStatuses.projects === "error") retryProjects();
    if (persistStatuses.photos === "error") retryPhotos();
    if (persistStatuses.logs === "error") retryLogs();
    if (persistStatuses.phases === "error") retryPhases();
    if (persistStatuses.inspections === "error") retryInspections();
    if (persistStatuses.costs === "error") retryCosts();
  };

  const selected = useMemo(
    () => projects.find((p) => p.id === selectedId) ?? null,
    [projects, selectedId]
  );
  const projectPhotos = useMemo(
    () => photos.filter((p) => p.projectId === selectedId && !p.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [photos, selectedId]
  );
  const projectLogs = useMemo(
    () => logs.filter((l) => l.projectId === selectedId && !l.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [logs, selectedId]
  );
  const projectPhases = useMemo(
    () => phases.filter((p) => p.projectId === selectedId && !p.deletedAt).sort((a, b) => a.createdAt - b.createdAt),
    [phases, selectedId]
  );
  const projectInspections = useMemo(
    () => inspections.filter((i) => i.projectId === selectedId && !i.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [inspections, selectedId]
  );
  const projectCosts = useMemo(
    () => costs.filter((c) => c.projectId === selectedId && !c.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [costs, selectedId]
  );
  const projectCostTotal = useMemo(
    () => projectCosts.reduce((sum, cost) => sum + cost.amount, 0),
    [projectCosts]
  );

  const photoCount = (pid: string) => photos.filter((p) => p.projectId === pid && !p.deletedAt).length;
  const logCount = (pid: string) => logs.filter((l) => l.projectId === pid && !l.deletedAt).length;
  const costCount = (pid: string) => costs.filter((c) => c.projectId === pid && !c.deletedAt).length;

  const board = boardById("construction");

  const CONS_STATUS: { id: "preparing" | "active" | "done"; label: string }[] = [
    { id: "preparing", label: t("consStatusPreparing") },
    { id: "active", label: t("consStatusActive") },
    { id: "done", label: t("consStatusDone") },
  ];
  const statusLabel = (s?: string) => CONS_STATUS.find((x) => x.id === s)?.label ?? t("consStatusPreparing");
  const progressOf = (p: ConstructionProject) => {
    const done = [p.amount ? 1 : 0, p.cost || costCount(p.id) ? 1 : 0, photoCount(p.id) > 0 ? 1 : 0, logCount(p.id) > 0 ? 1 : 0] as number[];
    return Math.round((done.reduce((s, x) => s + x, 0) / done.length) * 100);
  };
  const filteredProjects = projects.filter((p) => !p.deletedAt && (statusFilter === "all" || p.status === statusFilter || (!p.status && statusFilter === "preparing")));

  // ---- project CRUD ----
  const openNewProject = () => {
    setEditProjectId(null);
    setPName(""); setPSite(""); setPClient(""); setPStart(""); setPEnd(""); setPNotes(""); setPAmount(""); setPCost(""); setPStatus("preparing");
    setProjectModal(true);
  };
  const openEditProject = () => {
    if (!selected) return;
    setEditProjectId(selected.id);
    setPName(selected.name); setPSite(selected.site); setPClient(selected.client);
    setPStart(selected.start); setPEnd(selected.end); setPNotes(selected.notes); setPAmount(selected.amount ? String(selected.amount) : ""); setPCost(selected.cost ? String(selected.cost) : ""); setPStatus(selected.status || "preparing");
    setProjectModal(true);
  };
  const saveProject = () => {
    if (!pName.trim()) {
      toast("info", t("consNameRequired"));
      return;
    }
    if (!editProjectId && trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    const amount = Math.max(0, parseInt(pAmount, 10) || 0);
    const cost = Math.max(0, parseInt(pCost, 10) || 0);
    if (editProjectId) {
      setProjects((prev) => prev.map((p) =>
        p.id === editProjectId
          ? { ...p, name: pName.trim(), site: pSite.trim(), client: pClient.trim(), start: pStart, end: pEnd, notes: pNotes.trim(), amount: amount || undefined, cost: cost || undefined, status: pStatus }
          : p
      ));
    } else {
      const id = newProjectId();
      const now = Date.now();
      setProjects((prev) => [
        ...prev,
        { id, name: pName.trim(), site: pSite.trim(), client: pClient.trim(), start: pStart, end: pEnd, notes: pNotes.trim(), amount: amount || undefined, cost: cost || undefined, status: pStatus, createdAt: now },
      ]);
      setSelectedId(id);
      toast("success", t("consProjectCreated"));
    }
    setProjectModal(false);
  };
  const deleteProject = () => {
    if (!selected) return;
    setProjects((prev) => prev.map((p) => (p.id === selected.id ? { ...p, deletedAt: Date.now() } : p)));
    setSelectedId(null);
    toast("success", t("consDeleted"));
  };

  // ---- photo ----
  const addPhotos = async (files: FileList | null) => {
    if (!files || !selectedId || !files.length) return;
    const candidates = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (!candidates.length) return;
    const available = hasBoardAccess ? candidates.length : boardTrialRemaining(trialUsed);
    if (!available) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    const selectedFiles = candidates.slice(0, available);
    const skipped = candidates.length - selectedFiles.length;
    setBusy(true);
    try {
      const now = Date.now();
      const added: ConstructionPhoto[] = [];
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const dataUrl = await resizeImage(file);
        added.push({
          id: "cp-" + now + "-" + i + "-" + Math.random().toString(36).slice(2, 6),
          projectId: selectedId,
          dataUrl,
          title: phTitle.trim() || file.name.replace(/\.[^.]+$/, ""),
          category: phCat,
          note: phNote.trim(),
          date: phDate,
          createdAt: now + i,
        });
      }
      if (added.length) {
        setPhotos((prev) => [...prev, ...added]);
        toast("success", skipped
          ? t("boardBatchTrimmed", { limit: BOARD_TRIAL_LIMIT, accepted: added.length, skipped })
          : t("consPhotosAdded"));
        setPhTitle(""); setPhNote("");
      }
    } catch (err) {
      console.error(err);
      toast("error", t("consPhotoError"));
    } finally {
      setBusy(false);
      setPhotoModal(false);
    }
  };

  const deletePhoto = (id: string) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, deletedAt: Date.now() } : p)));
    toast("success", t("consDeleted"));
  };

  // ---- log ----
  const openNewLog = () => {
    setLgDate(todayStr()); setLgWeather(WEATHERS[0]); setLgWork(""); setLgWorkers("1");
    setLgMachines(""); setLgNotes("");
    setLogModal(true);
  };
  const saveLog = () => {
    if (!selectedId) return;
    if (!lgWork.trim()) {
      toast("info", t("consWorkRequired"));
      return;
    }
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    const now = Date.now();
    const workers = Math.max(1, Math.min(999, parseInt(lgWorkers, 10) || 1));
    setLogs((prev) => [
      ...prev,
      {
        id: "cl-" + now + "-" + Math.random().toString(36).slice(2, 6),
        projectId: selectedId,
        date: lgDate,
        weather: lgWeather,
        work: lgWork.trim(),
        workers,
        machines: lgMachines.trim(),
        notes: lgNotes.trim(),
        createdAt: now,
      },
    ]);
    setLogModal(false);
  };
  const deleteLog = (id: string) => {
    setLogs((prev) => prev.map((l) => (l.id === id ? { ...l, deletedAt: Date.now() } : l)));
    toast("success", t("consDeleted"));
  };

  // ---- 工程表 ----
  const savePhase = () => {
    if (!selectedId || !phName.trim()) {
      toast("info", t("consPhaseNameRequired"));
      return;
    }
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    setPhases((prev) => [...prev, { id: newProjectId(), projectId: selectedId, name: phName.trim(), start: phStart, end: phEnd, done: false, createdAt: Date.now() }]);
    setPhaseModal(false);
    setPhName(""); setPhStart(""); setPhEnd("");
  };
  const togglePhase = (id: string) => {
    setPhases((prev) => prev.map((p) => (p.id === id ? { ...p, done: !p.done } : p)));
  };
  const deletePhase = (id: string) => {
    setPhases((prev) => prev.map((p) => (p.id === id ? { ...p, deletedAt: Date.now() } : p)));
    toast("success", t("consDeleted"));
  };

  // ---- 検査 ----
  const saveInspection = () => {
    if (!selectedId || !insItem.trim()) {
      toast("info", t("consInspectionItemRequired"));
      return;
    }
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    setInspections((prev) => [...prev, { id: newProjectId(), projectId: selectedId, date: insDate, item: insItem.trim(), result: insResult, note: insNote.trim(), createdAt: Date.now() }]);
    setInsModal(false);
    setInsItem(""); setInsNote(""); setInsResult("ok");
  };
  const deleteInspection = (id: string) => {
    setInspections((prev) => prev.map((i) => (i.id === id ? { ...i, deletedAt: Date.now() } : i)));
    toast("success", t("consDeleted"));
  };

  // ---- 原価資料 ----
  const openNewCost = () => {
    resetCostForm();
    setCostModal(true);
  };
  const openEditCost = (cost: ConstructionCostDocument) => {
    setEditCostId(cost.id);
    setCostVendor(cost.vendor);
    setCostDate(cost.date);
    setCostAmount(String(cost.amount));
    setCostCategory(cost.category);
    setCostInvoiceNumber(cost.invoiceNumber);
    setCostRegistrationNumber(cost.registrationNumber);
    setCostTaxRate(cost.taxRate);
    setCostNote(cost.note);
    setCostModal(true);
  };
  const saveCost = () => {
    if (!selectedId) return;
    const amount = Math.max(0, parseInt(costAmount, 10) || 0);
    if (!amount) {
      toast("info", t("consCostRequired"));
      return;
    }
    if (!editCostId && trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    const values = {
      projectId: selectedId,
      vendor: costVendor.trim(),
      date: costDate,
      amount,
      category: costCategory,
      invoiceNumber: costInvoiceNumber.trim(),
      registrationNumber: costRegistrationNumber.trim(),
      taxRate: costTaxRate.trim(),
      note: costNote.trim(),
    };
    if (editCostId) {
      setCosts((prev) => prev.map((cost) => cost.id === editCostId ? { ...cost, ...values } : cost));
    } else {
      setCosts((prev) => [...prev, { id: newProjectId(), createdAt: Date.now(), ...values }]);
    }
    setCostModal(false);
    resetCostForm();
  };
  const deleteCost = (id: string) => {
    setCosts((prev) => prev.map((c) => (c.id === id ? { ...c, deletedAt: Date.now() } : c)));
    toast("success", t("consDeleted"));
  };

  // ---- 黒板合成 ----
  const openBlackboard = (photo: ConstructionPhoto) => {
    setBbPhotoId(photo.id);
    setBbName(selected?.name || "");
    setBbDate(todayStr());
    setBbSite(selected?.site || "");
    setBbOpen(true);
  };
  const applyBlackboardToPhoto = async () => {
    if (!bbPhotoId) return;
    const photo = photos.find((p) => p.id === bbPhotoId);
    if (!photo) return;
    setBusy(true);
    try {
      const lines = [bbName, bbDate, bbSite].filter(Boolean);
      const dataUrl = await applyBlackboard(photo.dataUrl, lines.length ? lines : [bbDate]);
      setPhotos((prev) => prev.map((p) => (p.id === bbPhotoId ? { ...p, dataUrl } : p)));
      setBbOpen(false);
      toast("success", t("consBlackboardDone"));
    } catch (err) {
      console.error(err);
      toast("error", t("consBlackboardError"));
    } finally {
      setBusy(false);
    }
  };

  // ---- ゴミ箱 ----
  const recycleItems = useMemo(() => {
    const list = [
      ...projects.filter((p) => p.deletedAt).map((p) => ({ id: p.id, label: p.name, sub: t("consCountProjects"), deletedAt: p.deletedAt as number })),
      ...photos.filter((p) => p.deletedAt).map((p) => ({ id: p.id, label: p.title || "写真", sub: t("consCountPhotos"), deletedAt: p.deletedAt as number })),
      ...logs.filter((l) => l.deletedAt).map((l) => ({ id: l.id, label: `${l.date} ${l.work}`, sub: t("consCountLogs"), deletedAt: l.deletedAt as number })),
      ...costs.filter((c) => c.deletedAt).map((c) => ({ id: c.id, label: `${c.vendor || "原価資料"} ${c.amount.toLocaleString("ja-JP")}円`, sub: t("consCosts"), deletedAt: c.deletedAt as number })),
    ];
    return list.sort((a, b) => b.deletedAt - a.deletedAt);
  }, [projects, photos, logs, costs, t]);

  const restoreItem = (id: string) => {
    if (trialFull(trialUsed) && !hasBoardAccess) {
      toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
      return;
    }
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, deletedAt: undefined } : p)));
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, deletedAt: undefined } : p)));
    setLogs((prev) => prev.map((l) => (l.id === id ? { ...l, deletedAt: undefined } : l)));
    setCosts((prev) => prev.map((c) => (c.id === id ? { ...c, deletedAt: undefined } : c)));
    toast("success", t("recycleRestored"));
  };
  const purgeItem = (id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setLogs((prev) => prev.filter((l) => l.id !== id));
    setCosts((prev) => prev.filter((c) => c.id !== id));
    toast("success", t("recyclePurged"));
  };

  // ---- export ----
  const exportLogsCsv = () => {
    if (!selected) return;
    const rows = projectLogs.map((l) => [
      l.date, l.weather, l.work, l.workers, l.machines, l.notes,
    ]);
    const csv = [
      ["工事名", "日付", "天気", "作業内容", "作業員数", "機械・重機", "備考"],
      ...rows,
    ].map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`施工日誌_${selected.name}.csv`, csv);
    toast("success", t("consExported"));
  };

  const printLedger = () => {
    window.print();
  };

  const openCreator = () => {
    if (!selected) return;
    try {
      sessionStorage.setItem(
        "ft-cons-request",
        JSON.stringify({ client: selected.client, name: selected.name, site: selected.site })
      );
    } catch {}
    onOpenCreator?.();
  };

  const openEstimator = () => {
    if (!selected) return;
    try {
      sessionStorage.setItem(
        "ft-board-request",
        JSON.stringify({
          client: selected.client,
          name: selected.name,
          notes: `【工事見積】${selected.name}${selected.site ? `\n現場：${selected.site}` : ""}`,
          docType: "quotation",
          rows: selected.amount
            ? [{ itemName: `工事代金（${selected.name}）`, quantity: 1, unitPrice: selected.amount }]
            : undefined,
        })
      );
    } catch {}
    onOpenCreator?.();
  };

  const sendToLedger = () => {
    if (!selected || !selected.amount) return;
    void pushToLedger({
      clientName: selected.client || selected.name,
      date: selected.end || new Date().toISOString().slice(0, 10),
      amount: selected.amount,
      direction: "income",
      memo: `工事 ${selected.name}`,
      source: "建設",
    }).then(() => toast("success", t("consSentLedger"))).catch(() => toast("error", t("consLedgerError")));
  };

  // 工事CSV一括取込（工事名,現場,発注元,着工,竣工,請負金額,原価）
  const importProjectsCsv = async (file: File | undefined) => {
    if (!file) return;
    try {
      const rows = parseBoardCsv(await file.text()).filter((r) => !isHeaderRow(r));
      const now = Date.now();
      const added = rows
        .filter((r) => r.length >= 1 && pick(r, 0))
        .map((r, i) => ({
          id: newProjectId(),
          name: pick(r, 0),
          site: pick(r, 1),
          client: pick(r, 2),
          start: pick(r, 3),
          end: pick(r, 4),
          notes: "",
          amount: pickNum(r, 5) || undefined,
          cost: pickNum(r, 6) || undefined,
          createdAt: now + i,
        }));
      if (!added.length) {
        toast("info", t("consCsvEmpty"));
        return;
      }
      const accepted = hasBoardAccess ? added : added.slice(0, boardTrialRemaining(trialUsed));
      if (!accepted.length) {
        toast("info", t("boardLimitReached", { limit: BOARD_TRIAL_LIMIT }));
        return;
      }
      setProjects((prev) => [...prev, ...accepted]);
      const skipped = added.length - accepted.length;
      toast("success", skipped
        ? t("boardBatchTrimmed", { limit: BOARD_TRIAL_LIMIT, accepted: accepted.length, skipped })
        : t("consCsvImported", { count: accepted.length }));
    } catch (err) {
      console.error(err);
      toast("error", t("consCsvError"));
    }
  };

  const sendSelectedToLedger = () => {
    const sel = projects.filter((p) => !p.deletedAt && pushSelected.has(p.id) && p.amount);
    if (!sel.length) {
      toast("info", t("consSelectAmountFirst"));
      return;
    }
    void Promise.all(
      sel.map((p) => pushToLedger({
        clientName: p.client || p.name,
        date: p.end || new Date().toISOString().slice(0, 10),
        amount: p.amount as number,
        direction: "income",
        memo: `工事 ${p.name}`,
        source: "建設",
      }))
    )
      .then(() => {
        toast("success", t("consSentLedger"));
        setPushSelected(new Set());
      })
.catch(() => toast("error", t("consLedgerError")));
  };

  // 工事月報CSV（対象月の工事・写真・日誌・金額をまとめる）
  const exportConstructionMonthly = () => {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const monthProjects = projects.filter((p) => !p.deletedAt && ((p.start || "").startsWith(month) || (p.end || "").startsWith(month)));
    const rows = monthProjects.map((p) => [
      p.name, p.status || "preparing", p.site, p.client,
      photoCount(p.id), logCount(p.id), p.amount ? String(p.amount) : "",
    ]);
    const csv = [["工事名", "状態", "現場", "発注元", "写真", "日誌", "請負金額"], ...rows]
      .map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadCsv(`工事月報_${month}.csv`, csv);
    toast("success", t("consMonthlyExported"));
  };

  if (!loaded) {
    return (
      <div className="cons-workspace cons-loading">
        <span className="spinner" />
        <p>読み込み中...</p>
      </div>
    );
  }

  // ============ 项目列表视图 ============
  if (!selected) {
    return (
      <div className="cons-workspace">
        <div className="cons-header">
          <div className="cons-brand">
            <span className="cons-brand-icon"><Factory size={20} /></span>
            <div>
              <h1>{board.name} <em>β</em></h1>
              <p>{t("consHeaderDesc")}</p>
            </div>
          </div>
<div className="cons-header-stats">
          <span><Building2 size={14} /> {projects.filter((p) => !p.deletedAt).length} {t("consCountProjects")}</span>
          <span><ImageIcon size={14} /> {photos.filter((p) => !p.deletedAt).length} {t("consCountPhotos")}</span>
          <span><ClipboardList size={14} /> {logs.filter((l) => !l.deletedAt).length} {t("consCountLogs")}</span>
          <span><Banknote size={14} /> {costs.filter((c) => !c.deletedAt).length} {t("consCosts")}</span>
          <button type="button" className="cons-btn ghost" onClick={() => setRecycleOpen(true)} title={t("recycleTitle")}>
            <Trash2 size={14} /> {recycleItems.length}
          </button>
        </div>
      </div>

      <BoardSaveStatus statuses={Object.values(persistStatuses)} onRetry={retryFailedSaves} />
      <BetaTrialBanner boardId="construction" count={trialUsed} />

      <OnboardStrip boardId="construction" title={t("consOnboardTitle")} steps={[t("consNewProject"), t("consAddLog"), t("consCreateInvoice")]} />

      <div className="cons-list-head">
          <h2>{t("consProjects")} <small className="care-month">{filteredProjects.length}</small></h2>
          <div className="cons-list-actions">
            {pushSelected.size > 0 && (
              <button className="cons-btn primary" onClick={sendSelectedToLedger}><Send size={14} /> {t("consSendLedger")} ({pushSelected.size})</button>
            )}
            <button className="cons-btn ghost" onClick={exportConstructionMonthly}><Download size={14} /> {t("consMonthly")}</button>
            <button className="cons-btn ghost" onClick={() => csvInputRef.current?.click()}><Upload size={14} /> {t("consCsvImport")}</button>
            <input ref={csvInputRef} type="file" accept=".csv,.txt,text/csv" hidden onChange={(e) => void importProjectsCsv(e.target.files?.[0])} />
            <button className="btn-primary" onClick={openNewProject}><Plus size={14} /> {t("consNewProject")}</button>
          </div>
        </div>

        <div className="cons-filter-row">
          {([{ id: "all", label: t("consFilterAll") } as const, ...CONS_STATUS]).map((f) => (
            <button
              key={f.id}
              type="button"
              className={"cons-filter-chip" + (statusFilter === f.id ? " active" : "")}
              onClick={() => setStatusFilter(f.id as typeof statusFilter)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {projects.length === 0 ? (
          <div className="cons-empty">
            <Factory size={28} />
            <p>{t("consEmptyProjects")}</p>
            <button className="btn-primary" onClick={openNewProject}><Plus size={14} /> {t("consNewProject")}</button>
          </div>
        ) : (
          <div className="cons-project-grid">
            {filteredProjects.sort((a, b) => b.createdAt - a.createdAt).map((p) => (
              <button key={p.id} type="button" className={"cons-project-card" + (pushSelected.has(p.id) ? " selected" : "")} onClick={() => setSelectedId(p.id)}>
                <span
                  className="cons-card-check"
                  role="checkbox"
                  aria-checked={pushSelected.has(p.id)}
                  tabIndex={0}
                  onClick={(e) => { e.stopPropagation(); setPushSelected((prev) => { const n = new Set(prev); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; }); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); setPushSelected((prev) => { const n = new Set(prev); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; }); } }}
                >
                  {pushSelected.has(p.id) ? <Check size={12} /> : null}
                </span>
                <div className="cons-project-card-head">
                  <strong>{p.name}</strong>
                  <span className={"cons-status-badge " + (p.status || "preparing")}>{statusLabel(p.status)}</span>
                </div>
                <div className="cons-project-card-meta">
                  <span title={t("consSite")}><Wrench size={12} /> {p.site || "—"}</span>
                  <span title={t("consClient")}><Building2 size={12} /> {p.client || "—"}</span>
                </div>
                <div className="cons-project-card-dates">
                  <Calendar size={12} /> {p.start || "—"} ~ {p.end || "—"}
                </div>
                <div className="cons-project-card-tags">
                  <span><ImageIcon size={12} /> {photoCount(p.id)}</span>
                  <span><ClipboardList size={12} /> {logCount(p.id)}</span>
                  {p.amount ? <span><Banknote size={12} /> {p.amount.toLocaleString("ja-JP")}円</span> : null}
                </div>
                <div className="cons-progress">
                  <span className="cons-progress-track"><i style={{ width: progressOf(p) + "%" }} /></span>
                  <small>{progressOf(p)}%</small>
                </div>
              </button>
            ))}
          </div>
        )}

        {projectModal && (
          <ModalShell ariaLabel={t("consNewProject")} onClose={() => setProjectModal(false)}>
              <div className="cons-modal-head">
                <h3>{editProjectId ? t("consEditProject") : t("consNewProject")}</h3>
                <button type="button" className="cons-modal-close" onClick={() => setProjectModal(false)}><X size={16} /></button>
              </div>
              <div className="cons-form">
                <label>{t("consName")} <b>*</b>
                  <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder={t("consNamePlaceholder")} />
                </label>
                <div className="cons-form-row">
                  <label>{t("consSite")}
                    <input value={pSite} onChange={(e) => setPSite(e.target.value)} placeholder={t("consSitePlaceholder")} />
                  </label>
                  <label>{t("consClient")}
                    <input value={pClient} onChange={(e) => setPClient(e.target.value)} placeholder={t("consClientPlaceholder")} />
                  </label>
                </div>
                <div className="cons-form-row">
                  <label>{t("consStart")}
                    <input type="date" value={pStart} onChange={(e) => setPStart(e.target.value)} />
                  </label>
                  <label>{t("consEnd")}
                    <input type="date" value={pEnd} onChange={(e) => setPEnd(e.target.value)} />
                  </label>
                </div>
                <label>{t("consNotes")}
                  <textarea value={pNotes} onChange={(e) => setPNotes(e.target.value)} rows={2} />
                </label>
              </div>
              <div className="cons-modal-actions">
                <button className="cons-btn ghost" onClick={() => setProjectModal(false)}>{t("consCancel")}</button>
                <button className="btn-primary" onClick={saveProject}><Save size={14} /> {t("consSave")}</button>
              </div>
          </ModalShell>
        )}

        {recycleOpen && (
          <RecycleBin items={recycleItems} onRestore={restoreItem} onPurge={purgeItem} onClose={() => setRecycleOpen(false)} />
        )}
      </div>
    );
  }

  // ============ 项目详情视图 ============
  return (
    <div className="cons-workspace">
      <div className="cons-header">
        <div className="cons-brand">
          <span className="cons-brand-icon"><Factory size={20} /></span>
          <div>
            <h1>{board.name} <em>β</em></h1>
            <p>{t("consHeaderDesc")}</p>
          </div>
        </div>
<div className="cons-header-stats">
          <span><Building2 size={14} /> {projects.filter((p) => !p.deletedAt).length} {t("consCountProjects")}</span>
          <span><ImageIcon size={14} /> {photos.filter((p) => !p.deletedAt).length} {t("consCountPhotos")}</span>
          <span><ClipboardList size={14} /> {logs.filter((l) => !l.deletedAt).length} {t("consCountLogs")}</span>
          <span><Banknote size={14} /> {projectCosts.length} {t("consCosts")}</span>
          <button type="button" className="cons-btn ghost" onClick={() => setRecycleOpen(true)} title={t("recycleTitle")}>
            <Trash2 size={14} /> {recycleItems.length}
          </button>
        </div>
      </div>

      <BoardSaveStatus statuses={Object.values(persistStatuses)} onRetry={retryFailedSaves} />
      <BetaTrialBanner boardId="construction" count={trialUsed} />

      <OnboardStrip boardId="construction" title={t("consOnboardTitle")} steps={[t("consNewProject"), t("consAddLog"), t("consCreateInvoice")]} />

      <div className="cons-detail">
        <button type="button" className="cons-back" onClick={() => setSelectedId(null)}>
          <ArrowLeft size={14} /> {t("consBack")}
        </button>

        <div className="cons-project-info">
          <div className="cons-project-info-head">
            <div>
              <h2>{selected.name} <span className={"cons-status-badge " + (selected.status || "preparing")}>{statusLabel(selected.status)}</span></h2>
              <p><Wrench size={12} /> {selected.site || "—"} <span className="dot" /> <Building2 size={12} /> {selected.client || "—"}</p>
            </div>
            <div className="cons-project-actions">
              <button type="button" className="cons-btn primary" onClick={openCreator}><FileText size={14} /> {t("consCreateInvoice")}</button>
              <button type="button" className="cons-btn ghost" onClick={openEstimator}><FileText size={14} /> {t("consCreateQuotation")}</button>
              {selected.amount ? (
                <button type="button" className="cons-btn primary" onClick={sendToLedger}><Send size={14} /> {t("consSendLedger")}</button>
              ) : null}
              <button type="button" className="cons-btn ghost" onClick={openEditProject}><Pencil size={14} /> {t("consEdit")}</button>
              <button type="button" className="cons-btn ghost danger" onClick={deleteProject}><Trash2 size={14} /> {t("consDelete")}</button>
            </div>
          </div>
          <div className="cons-project-info-row">
            <span><Calendar size={12} /> {selected.start || "—"} ~ {selected.end || "—"}</span>
            {selected.amount ? (
              <span className="cons-profit">
                <strong>{t("consProfit")}: {(selected.amount - (selected.cost || 0)).toLocaleString("ja-JP")}円</strong>
                {selected.cost ? <small> / {t("consCost")} {selected.cost.toLocaleString("ja-JP")}円</small> : null}
              </span>
            ) : null}
            {selected.notes && <span className="cons-project-notes">{selected.notes}</span>}
          </div>
        </div>

        <div className="cons-tabs">
          {([
            ["overview", t("consOverview"), FileText],
            ["photos", t("consPhotos") + " (" + projectPhotos.length + ")", ImageIcon],
            ["logs", t("consLogs") + " (" + projectLogs.length + ")", ClipboardList],
            ["phases", t("consPhases"), ClipboardCheck],
            ["inspections", t("consInspections"), ShieldCheck],
            ["costs", t("consCosts") + " (" + projectCosts.length + ")", Banknote],
          ] as [Tab, string, typeof FileText][]).map(([id, label, Icon]) => (
            <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <div className="cons-overview">
            <div className="cons-overview-grid">
              <div className="cons-overview-card">
                <span className="cons-overview-icon"><ImageIcon size={16} /></span>
                <strong>{projectPhotos.length}</strong>
                <small>{t("consCountPhotos")}</small>
              </div>
              <div className="cons-overview-card">
                <span className="cons-overview-icon"><ClipboardList size={16} /></span>
                <strong>{projectLogs.length}</strong>
                <small>{t("consCountLogs")}</small>
              </div>
              <div className="cons-overview-card">
                <span className="cons-overview-icon"><Banknote size={16} /></span>
                <strong>{projectCosts.length}</strong>
                <small>{t("consCosts")} / {projectCostTotal.toLocaleString("ja-JP")}円</small>
              </div>
            </div>
            {projectLogs.length > 0 && (
              <div className="cons-recent-logs">
                <h3>{t("consRecentLogs")}</h3>
                {projectLogs.slice(0, 3).map((l) => (
                  <div key={l.id} className="cons-recent-log">
                    <span className="cons-recent-log-date">{l.date}</span>
                    <span>{l.weather}</span>
                    <span className="cons-recent-log-work">{l.work}</span>
                    <span><Users size={12} /> {l.workers}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "photos" && (
          <div className="cons-photos">
            <div className="cons-section-head">
              <h3>{t("consPhotos")}</h3>
              <div className="cons-section-actions">
                <button type="button" className="cons-btn ghost" onClick={printLedger}><Printer size={14} /> {t("consPrint")}</button>
                <button type="button" className="btn-primary" onClick={() => setPhotoModal(true)}><Camera size={14} /> {t("consAddPhoto")}</button>
              </div>
            </div>

            {projectPhotos.length === 0 ? (
              <div className="cons-empty small">
                <ImageIcon size={24} />
                <p>{t("consEmptyPhotos")}</p>
                <button className="btn-primary" onClick={() => setPhotoModal(true)}><Camera size={14} /> {t("consAddPhoto")}</button>
              </div>
            ) : (
              <div className="cons-photo-grid">
                {projectPhotos.map((ph) => (
                  <div key={ph.id} className="cons-photo-card">
                    <img src={ph.dataUrl} alt={ph.title} loading="lazy" />
                    <div className="cons-photo-meta">
                      <div className="cons-photo-head">
                        <strong>{ph.title}</strong>
                        <div className="cons-photo-actions">
                          <button type="button" className="cons-photo-tool" onClick={() => openBlackboard(ph)} title={t("consBlackboard")}>
                            <Type size={12} />
                          </button>
                          <button type="button" className="cons-photo-delete" onClick={() => deletePhoto(ph.id)} title={t("consDelete")}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                      <div className="cons-photo-tags">
                        <span style={{ background: CATEGORY_COLORS[ph.category] + "22", color: CATEGORY_COLORS[ph.category] }}>
                          {CATEGORY_LABELS[ph.category]}
                        </span>
                        <span>{ph.date}</span>
                      </div>
                      {ph.note && <small className="cons-photo-note">{ph.note}</small>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "logs" && (
          <div className="cons-logs">
            <div className="cons-section-head">
              <h3>{t("consLogs")}</h3>
              <div className="cons-section-actions">
                <button type="button" className="cons-btn ghost" onClick={exportLogsCsv}><Download size={14} /> {t("consExportCsv")}</button>
                <button type="button" className="btn-primary" onClick={openNewLog}><Plus size={14} /> {t("consAddLog")}</button>
              </div>
            </div>

            {projectLogs.length === 0 ? (
              <div className="cons-empty small">
                <ClipboardList size={24} />
                <p>{t("consEmptyLogs")}</p>
                <button className="btn-primary" onClick={openNewLog}><Plus size={14} /> {t("consAddLog")}</button>
              </div>
            ) : (
              <div className="cons-log-list">
                {projectLogs.map((l) => (
                  <div key={l.id} className="cons-log-card">
                    <div className="cons-log-date">
                      <strong>{l.date}</strong>
                      <span>{l.weather}</span>
                    </div>
                    <div className="cons-log-body">
                      <p className="cons-log-work">{l.work}</p>
                      <div className="cons-log-meta">
                        <span><Users size={12} /> {t("consWorkersShort")}: {l.workers}</span>
                        {l.machines && <span><Wrench size={12} /> {l.machines}</span>}
                        {l.notes && <span className="cons-log-notes">{l.notes}</span>}
                      </div>
                    </div>
                    <button type="button" className="cons-photo-delete" onClick={() => deleteLog(l.id)} title={t("consDelete")}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {tab === "phases" && (
        <div className="cons-logs">
          <div className="cons-section-head">
            <h3>{t("consPhases")} ({projectPhases.length})</h3>
            <div className="cons-section-actions">
              <button type="button" className="btn-primary" onClick={() => setPhaseModal(true)}><Plus size={14} /> {t("consAddPhase")}</button>
            </div>
          </div>
          {projectPhases.length === 0 ? (
            <div className="cons-empty small">
              <ClipboardList size={24} />
              <p>{t("consEmptyPhases")}</p>
              <button className="btn-primary" onClick={() => setPhaseModal(true)}><Plus size={14} /> {t("consAddPhase")}</button>
            </div>
          ) : (
            <div className="cons-log-list">
              {projectPhases.map((p) => (
                <div key={p.id} className="cons-log-card">
                  <div className="cons-log-body">
                    <p className="cons-log-work">{p.name}</p>
                    <div className="cons-log-meta">
                      <span><Calendar size={12} /> {p.start || "—"} ~ {p.end || "—"}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={p.done ? "cons-btn primary" : "cons-btn ghost"}
                    onClick={() => togglePhase(p.id)}
                  >
                    <Check size={12} /> {p.done ? t("consDone") : t("consPending")}
                  </button>
                  <button type="button" className="cons-photo-delete" onClick={() => deletePhase(p.id)} title={t("consDelete")}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "inspections" && (
        <div className="cons-logs">
          <div className="cons-section-head">
            <h3>{t("consInspections")} ({projectInspections.length})</h3>
            <div className="cons-section-actions">
              <button type="button" className="btn-primary" onClick={() => setInsModal(true)}><Plus size={14} /> {t("consAddInspection")}</button>
            </div>
          </div>
          {projectInspections.length === 0 ? (
            <div className="cons-empty small">
              <ShieldCheck size={24} />
              <p>{t("consEmptyInspections")}</p>
              <button className="btn-primary" onClick={() => setInsModal(true)}><Plus size={14} /> {t("consAddInspection")}</button>
            </div>
          ) : (
            <div className="cons-log-list">
              {projectInspections.map((i) => (
                <div key={i.id} className="cons-log-card">
                  <div className="cons-log-date">
                    <strong>{i.date || "—"}</strong>
                    <span className={"cons-ins-result " + i.result}>{i.result === "ok" ? t("consResultOk") : t("consResultNg")}</span>
                  </div>
                  <div className="cons-log-body">
                    <p className="cons-log-work">{i.item}</p>
                    {i.note && <div className="cons-log-meta"><span>{i.note}</span></div>}
                  </div>
                  <button type="button" className="cons-photo-delete" onClick={() => deleteInspection(i.id)} title={t("consDelete")}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "costs" && (
        <div className="cons-logs">
          <div className="cons-section-head">
            <h3>{t("consCosts")} ({projectCosts.length}) <small className="care-month">{projectCostTotal.toLocaleString("ja-JP")}円</small></h3>
            <div className="cons-section-actions">
              <button type="button" className="cons-btn ghost" onClick={openNewCost}><Plus size={14} /> {t("consCostManual")}</button>
              <BoardOcrButton label={t("consAddCost")} onResult={(r) => {
                const mapped = mapConstructionCostOcr(r);
                resetCostForm();
                if (mapped.vendor) setCostVendor(mapped.vendor);
                if (mapped.date) setCostDate(mapped.date);
                if (mapped.amount) setCostAmount(String(mapped.amount));
                setCostCategory(mapped.category);
                if (mapped.invoiceNumber) setCostInvoiceNumber(mapped.invoiceNumber);
                if (mapped.registrationNumber) setCostRegistrationNumber(mapped.registrationNumber);
                if (mapped.taxRate) setCostTaxRate(mapped.taxRate);
                setCostNote((current) => appendOcrNote(
                  appendOcrNote(current, mapped.note || ""),
                  buildOcrAuditNote(r, mapped.category === "other" ? "原価区分確認" : "原価"),
                ));
                setCostModal(true);
              }} />
            </div>
          </div>

          {projectCosts.length === 0 ? (
            <div className="cons-empty small">
              <Banknote size={24} />
              <p>{t("consEmptyCosts")}</p>
              <button type="button" className="btn-primary" onClick={openNewCost}><Plus size={14} /> {t("consCostManual")}</button>
            </div>
          ) : (
            <div className="cons-log-list">
              {projectCosts.map((cost) => {
                const category = CONSTRUCTION_COST_CATEGORIES.find((item) => item.id === cost.category)?.label ?? cost.category;
                return (
                  <div key={cost.id} className="cons-log-card">
                    <div className="cons-log-date">
                      <strong>{cost.date || "—"}</strong>
                      <span>{category}</span>
                    </div>
                    <div className="cons-log-body">
                      <p className="cons-log-work">
                        {cost.vendor || "—"} <strong>{cost.amount.toLocaleString("ja-JP")}円</strong>
                      </p>
                      <div className="cons-log-meta">
                        {cost.invoiceNumber && <span>請求書番号: {cost.invoiceNumber}</span>}
                        {cost.registrationNumber && <span>登録番号: {cost.registrationNumber}</span>}
                        {cost.taxRate && <span>税: {cost.taxRate}</span>}
                        {cost.note && <span className="cons-log-notes">{cost.note}</span>}
                      </div>
                    </div>
                    <div className="cons-section-actions">
                      <button type="button" className="cons-photo-delete" onClick={() => openEditCost(cost)} title={t("consEdit")}>
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="cons-photo-delete" onClick={() => deleteCost(cost.id)} title={t("consDelete")}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {projectModal && (
        <ModalShell ariaLabel={t("consNewProject")} onClose={() => setProjectModal(false)}>
            <div className="cons-modal-head">
              <h3>{editProjectId ? t("consEditProject") : t("consNewProject")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setProjectModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <label>{t("consName")} <b>*</b>
                <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder={t("consNamePlaceholder")} />
              </label>
              <div className="cons-form-row">
                <label>{t("consSite")}
                  <input value={pSite} onChange={(e) => setPSite(e.target.value)} placeholder={t("consSitePlaceholder")} />
                </label>
                <label>{t("consClient")}
                  <input value={pClient} onChange={(e) => setPClient(e.target.value)} list="cons-clients" placeholder={t("consClientPlaceholder")} />
                  <datalist id="cons-clients">
                    {[...new Set(projects.map((p) => p.client).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja")).map((c) => <option key={c} value={c} />)}
                  </datalist>
                </label>
              </div>
              <div className="cons-form-row">
                <label>{t("consStart")}
                  <input type="date" value={pStart} onChange={(e) => setPStart(e.target.value)} />
                </label>
                <label>{t("consEnd")}
                  <input type="date" value={pEnd} onChange={(e) => setPEnd(e.target.value)} />
                </label>
              </div>
              <label>{t("consAmount")}
                <input type="number" min={0} value={pAmount} onChange={(e) => setPAmount(e.target.value)} placeholder="0" />
              </label>
              <label>{t("consCost")}
                <input type="number" min={0} value={pCost} onChange={(e) => setPCost(e.target.value)} placeholder="0" />
              </label>
              <label>{t("consStatus")}
                <select value={pStatus} onChange={(e) => setPStatus(e.target.value as "preparing" | "active" | "done")}>
                  {CONS_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
              <label>{t("consNotes")}
                <textarea value={pNotes} onChange={(e) => setPNotes(e.target.value)} rows={2} />
              </label>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setProjectModal(false)}>{t("consCancel")}</button>
              <button className="btn-primary" onClick={saveProject}><Save size={14} /> {t("consSave")}</button>
            </div>
        </ModalShell>
      )}

      {photoModal && (
        <ModalShell ariaLabel={t("consAddPhoto")} onClose={() => setPhotoModal(false)}>
            <div className="cons-modal-head">
              <h3>{t("consAddPhoto")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setPhotoModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <label>{t("consPhotoTitle")}
                <input value={phTitle} onChange={(e) => setPhTitle(e.target.value)} placeholder={t("consPhotoTitlePlaceholder")} />
              </label>
              <div className="cons-form-row">
                <label>{t("consPhotoCategory")}
                  <select value={phCat} onChange={(e) => setPhCat(e.target.value as PhotoCategory)}>
                    {PHOTO_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </label>
                <label>{t("consDate")}
                  <input type="date" value={phDate} onChange={(e) => setPhDate(e.target.value)} />
                </label>
              </div>
              <label>{t("consNotes")}
                <textarea value={phNote} onChange={(e) => setPhNote(e.target.value)} rows={2} />
              </label>
              <div className="cons-capture-actions">
                <button
                  type="button"
                  className="cons-capture-btn"
                  disabled={busy}
                  onClick={() => cameraRef.current?.click()}
                >
                  <Camera size={14} /> {t("consCapture")}
                </button>
                <button
                  type="button"
                  className="cons-capture-btn"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                >
                  <ImageIcon size={14} /> {t("consPickImage")}
                </button>
                <input
                  ref={cameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => void addPhotos(e.target.files)}
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => void addPhotos(e.target.files)}
                />
              </div>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setPhotoModal(false)}>{t("consCancel")}</button>
            </div>
        </ModalShell>
      )}

      {logModal && (
        <ModalShell ariaLabel={t("consAddLog")} onClose={() => setLogModal(false)}>
            <div className="cons-modal-head">
              <h3>{t("consAddLog")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setLogModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <div className="cons-form-row">
                <label>{t("consDate")}
                  <input type="date" value={lgDate} onChange={(e) => setLgDate(e.target.value)} />
                </label>
                <label>{t("consWeather")}
                  <select value={lgWeather} onChange={(e) => setLgWeather(e.target.value)}>
                    {WEATHERS.map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                </label>
              </div>
              <label>{t("consWork")} <b>*</b>
                <textarea value={lgWork} onChange={(e) => setLgWork(e.target.value)} rows={3} placeholder={t("consWorkPlaceholder")} />
              </label>
              <div className="cons-form-row">
                <label>{t("consWorkers")}
                  <input type="number" min={1} max={999} value={lgWorkers} onChange={(e) => setLgWorkers(e.target.value)} />
                </label>
                <label>{t("consMachines")}
                  <input value={lgMachines} onChange={(e) => setLgMachines(e.target.value)} placeholder={t("consMachinesPlaceholder")} />
                </label>
              </div>
              <label>{t("consNotes")}
                <textarea value={lgNotes} onChange={(e) => setLgNotes(e.target.value)} rows={2} />
              </label>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setLogModal(false)}>{t("consCancel")}</button>
              <button className="btn-primary" onClick={saveLog}><Save size={14} /> {t("consSave")}</button>
            </div>
        </ModalShell>
      )}

      {phaseModal && (
        <ModalShell ariaLabel={t("consAddPhase")} onClose={() => setPhaseModal(false)}>
            <div className="cons-modal-head">
              <h3>{t("consAddPhase")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setPhaseModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <label>{t("consPhaseName")} <b>*</b>
                <input value={phName} onChange={(e) => setPhName(e.target.value)} placeholder={t("consPhaseNamePlaceholder")} />
              </label>
              <div className="cons-form-row">
                <label>{t("consStart")}
                  <input type="date" value={phStart} onChange={(e) => setPhStart(e.target.value)} />
                </label>
                <label>{t("consEnd")}
                  <input type="date" value={phEnd} onChange={(e) => setPhEnd(e.target.value)} />
                </label>
              </div>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setPhaseModal(false)}>{t("consCancel")}</button>
              <button className="btn-primary" onClick={savePhase}><Save size={14} /> {t("consSave")}</button>
            </div>
        </ModalShell>
      )}

      {insModal && (
        <ModalShell ariaLabel={t("consAddInspection")} onClose={() => setInsModal(false)}>
            <div className="cons-modal-head">
              <h3>{t("consAddInspection")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setInsModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <div className="cons-form-row">
                <label>{t("consDate")}
                  <input type="date" value={insDate} onChange={(e) => setInsDate(e.target.value)} />
                </label>
                <label>{t("consInspectionResult")}
                  <select value={insResult} onChange={(e) => setInsResult(e.target.value as "ok" | "ng")}>
                    <option value="ok">{t("consResultOk")}</option>
                    <option value="ng">{t("consResultNg")}</option>
                  </select>
                </label>
              </div>
              <label>{t("consInspectionItem")} <b>*</b>
                <input value={insItem} onChange={(e) => setInsItem(e.target.value)} placeholder={t("consInspectionItemPlaceholder")} />
              </label>
              <label>{t("consNotes")}
                <textarea value={insNote} onChange={(e) => setInsNote(e.target.value)} rows={2} />
              </label>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setInsModal(false)}>{t("consCancel")}</button>
              <button className="btn-primary" onClick={saveInspection}><Save size={14} /> {t("consSave")}</button>
            </div>
        </ModalShell>
      )}

      {costModal && (
        <ModalShell ariaLabel={t("consCostNew")} onClose={() => setCostModal(false)}>
            <div className="cons-modal-head">
              <h3>{editCostId ? t("consCostEdit") : t("consCostNew")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setCostModal(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <label>{t("consCostVendor")}
                <input value={costVendor} onChange={(e) => setCostVendor(e.target.value)} placeholder={t("consClientPlaceholder")} />
              </label>
              <div className="cons-form-row">
                <label>{t("consDate")}
                  <input type="date" value={costDate} onChange={(e) => setCostDate(e.target.value)} />
                </label>
                <label>{t("consCostAmount")} <b>*</b>
                  <input type="number" min={0} value={costAmount} onChange={(e) => setCostAmount(e.target.value)} placeholder="0" />
                </label>
              </div>
              <label>{t("consCostCategory")}
                <select value={costCategory} onChange={(e) => setCostCategory(e.target.value as ConstructionCostCategory)}>
                  {CONSTRUCTION_COST_CATEGORIES.map((category) => (
                    <option key={category.id} value={category.id}>{category.label}</option>
                  ))}
                </select>
              </label>
              <div className="cons-form-row">
                <label>{t("consCostNumber")}
                  <input value={costInvoiceNumber} onChange={(e) => setCostInvoiceNumber(e.target.value)} />
                </label>
                <label>{t("consCostRegistration")}
                  <input value={costRegistrationNumber} onChange={(e) => setCostRegistrationNumber(e.target.value)} />
                </label>
              </div>
              <label>{t("consTaxRate")}
                <input value={costTaxRate} onChange={(e) => setCostTaxRate(e.target.value)} placeholder="10%" />
              </label>
              <label>{t("consCostNote")}
                <textarea value={costNote} onChange={(e) => setCostNote(e.target.value)} rows={3} />
              </label>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setCostModal(false)}>{t("consCancel")}</button>
              <button className="btn-primary" onClick={saveCost}><Save size={14} /> {t("consSave")}</button>
            </div>
        </ModalShell>
      )}

      {bbOpen && (
        <ModalShell ariaLabel={t("consBlackboard")} onClose={() => setBbOpen(false)}>
            <div className="cons-modal-head">
              <h3><Type size={16} /> {t("consBlackboard")}</h3>
              <button type="button" className="cons-modal-close" onClick={() => setBbOpen(false)}><X size={16} /></button>
            </div>
            <div className="cons-form">
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{t("consBlackboardDesc")}</p>
              <label>{t("consName")}
                <input value={bbName} onChange={(e) => setBbName(e.target.value)} />
              </label>
              <div className="cons-form-row">
                <label>{t("consDate")}
                  <input type="date" value={bbDate} onChange={(e) => setBbDate(e.target.value)} />
                </label>
                <label>{t("consSite")}
                  <input value={bbSite} onChange={(e) => setBbSite(e.target.value)} />
                </label>
              </div>
            </div>
            <div className="cons-modal-actions">
              <button className="cons-btn ghost" onClick={() => setBbOpen(false)}>{t("consCancel")}</button>
              <button className="btn-primary" onClick={() => void applyBlackboardToPhoto()}><Save size={14} /> {t("consBlackboardApply")}</button>
            </div>
        </ModalShell>
      )}

      {recycleOpen && (
        <RecycleBin items={recycleItems} onRestore={restoreItem} onPurge={purgeItem} onClose={() => setRecycleOpen(false)} />
      )}
    </div>
  );
}
