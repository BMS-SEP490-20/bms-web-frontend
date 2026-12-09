/**
 * @file QualityControlManagementPage.jsx
 * @description Giao diện Kiểm soát chất lượng nội kiểm (IQC) & Biểu đồ Levey-Jennings (UC111–UC118).
 * Hỗ trợ quản lý lô QC, ghi nhận lượt chạy, đánh giá đa quy tắc Westgard (1-2s, 1-3s, 2-2s, R-4s)
 * và ký duyệt khắc phục (CAPA) mở khóa máy phân tích (chỉ Manager — BR-098).
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
    TestTube2,
    TrendingUp,
    AlertTriangle,
    CheckCircle2,
    Plus,
    Lock,
    Unlock,
    RefreshCw,
    UserCheck,
    Info,
    Search
} from "lucide-react";
import TablePagination, { usePagination } from "../../../components/ui/TablePagination";
import {
    QC_LIMITS,
    fetchQcLots,
    createQcLot,
    toggleQcLotStatus,
    recordQcRun,
    fetchLeveyJenningsData,
    signoffCorrectiveAction,
    fetchQcDashboardSummary,
    fetchQcFlags
} from "../api/qcApi";
import { useAuth } from "../../../shared/contexts/AuthContext";

/**
 * Extracts a human-readable error message from an Axios/API error object.
 * @param {any} err Caught error object.
 * @param {string} [fallback='Không thể thực hiện thao tác QC.'] Default message when no server detail is present.
 * @returns {string} Localized error message suitable for alert display.
 */
function formatApiError(err, fallback = "Không thể thực hiện thao tác QC.") {
    return err?.response?.data?.detail
        || err?.response?.data?.message
        || err?.response?.data?.title
        || err?.message
        || fallback;
}

/**
 * Normalizes a role name string for case-insensitive RBAC comparisons.
 * @param {string|null|undefined} role Raw role string.
 * @returns {string} Trimmed lowercase role identifier.
 */
function normalizeRole(role) {
    return String(role || "").trim().toLowerCase();
}

/**
 * Formats a raw Westgard rule code into a plain-Vietnamese clinical label.
 * @param {string} rule Raw Westgard rule identifier (e.g. "1_3s", "1_2s").
 * @returns {string} Readable rule label.
 */
function formatRuleLabel(rule) {
    const r = String(rule || "").replace(/^Westgard_/i, "").toLowerCase();
    const map = {
        "1_2s": "1-2s · Lệch nhẹ",
        "1_3s": "1-3s · Khóa máy",
        "2_2s": "2-2s · Lệch hệ thống",
        "r_4s": "R-4s · Sai số ngẫu nhiên",
        "4_1s": "4-1s · Xu hướng lệch",
        "10_x": "10x · Lệch chuỗi dài"
    };
    return map[r] || rule;
}

/**
 * Maps a raw Westgard evaluation status code to a Vietnamese badge label and Bootstrap utility classes.
 * @param {string|null|undefined} status Evaluation status (`PASS`, `WARNING_1_2S`, `REJECT_*`).
 * @returns {{ label: string, cls: string }} Badge display text and CSS class list.
 */
function formatWestgardStatus(status) {
    const s = String(status || "").toUpperCase();
    if (s === "PASS") return { label: "Đạt chuẩn", cls: "bg-success-subtle text-success border border-success-subtle" };
    if (s === "WARNING_1_2S") return { label: "Cảnh báo (1-2s)", cls: "bg-warning-subtle text-dark border border-warning" };
    if (s.includes("REJECT")) return { label: `Từ chối (${s.replace("REJECT_", "").replace("_", "-")})`, cls: "bg-danger text-white" };
    return { label: status || "Không xác định", cls: "bg-secondary-subtle text-secondary" };
}

/**
 * Computes an ISO calendar date string (`YYYY-MM-DD`) offset by `daysAhead` from today.
 * @param {number} daysAhead Number of days to add to the current date.
 * @returns {string} Future date formatted as `YYYY-MM-DD`.
 */
function getFutureDateIso(daysAhead) {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    return d.toISOString().split("T")[0];
}

const INITIAL_LOT_FORM = {
    lotNumber: "",
    controlName: "",
    analyteName: "Glucose",
    instrumentId: "ROCHE-COBAS-C501",
    manufacturer: "Bio-Rad Laboratories",
    level: 1,
    targetMean: "",
    targetStandardDeviation: "",
    unit: "mmol/L",
    expirationDate: getFutureDateIso(365)
};

/**
 * Internal Quality Control (IQC) & Levey-Jennings management dashboard (UC111–UC118).
 * Provides QC lot lifecycle controls, real-time Z-score preview, Westgard multi-rule run recording,
 * Levey-Jennings chart inspection, and Manager-only CAPA analyzer unlock sign-off (BR-098).
 * @returns {JSX.Element} Rendered QC management workspace.
 */
export default function QualityControlManagementPage() {
    const { user } = useAuth();
    const canSignoffUnlock = useMemo(() => {
        const roles = []
            .concat(user?.roles || [])
            .concat(user?.role || [])
            .map(normalizeRole);
        return roles.some((r) => r === "manager" || r === "clinicmanager");
    }, [user]);

    const [lots, setLots] = useState([]);
    const [lotSearch, setLotSearch] = useState("");
    const [selectedLotId, setSelectedLotId] = useState("");
    const [ljData, setLjData] = useState(null);
    const [qcError, setQcError] = useState("");
    const [qcSuccess, setQcSuccess] = useState("");
    const [summary, setSummary] = useState({
        activeLotsCount: 0,
        runsTodayCount: 0,
        inControlRate: 100,
        activeWarningsCount: 0,
        activeRejectionsCount: 0,
        lockedAnalyzersCount: 0
    });
    const [flags, setFlags] = useState([]);
    const [activeTab, setActiveTab] = useState("chart");
    const [isLoading, setIsLoading] = useState(false);

    const [showRecordModal, setShowRecordModal] = useState(false);
    const [measuredValue, setMeasuredValue] = useState("");
    const [operatorName, setOperatorName] = useState(
        () => user?.fullName || user?.name || user?.username || "KTV Phòng Xét Nghiệm"
    );
    const [recordResult, setRecordResult] = useState(null);
    const [isRecording, setIsRecording] = useState(false);

    const [showCreateLotModal, setShowCreateLotModal] = useState(false);
    const [newLotForm, setNewLotForm] = useState(INITIAL_LOT_FORM);
    const [isCreatingLot, setIsCreatingLot] = useState(false);

    const [showSignoffModal, setShowSignoffModal] = useState(false);
    const [selectedRunForSignoff, setSelectedRunForSignoff] = useState(null);
    const [correctiveActionNotes, setCorrectiveActionNotes] = useState("");
    const [isSigningOff, setIsSigningOff] = useState(false);

    useEffect(() => {
        const resolvedName = user?.fullName || user?.name || user?.username;
        if (resolvedName) setOperatorName(resolvedName);
    }, [user]);

    const filteredLots = useMemo(() => {
        const kw = lotSearch.trim().toLowerCase();
        if (!kw) return lots;
        return lots.filter((l) =>
            [l.lotNumber, l.controlName, l.analyteName, l.instrumentId]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(kw))
        );
    }, [lots, lotSearch]);

    const lotsPag = usePagination(filteredLots, 10);
    const qcFlagsPag = usePagination(flags, 10);

    const selectedLotObj = useMemo(
        () => lots.find((l) => l.id === selectedLotId) || null,
        [lots, selectedLotId]
    );

    const tomorrowIso = useMemo(() => getFutureDateIso(1), []);

    const lotValidation = useMemo(() => {
        const mean = Number(newLotForm.targetMean);
        const sd = Number(newLotForm.targetStandardDeviation);
        const hasMean = newLotForm.targetMean !== "";
        const hasSd = newLotForm.targetStandardDeviation !== "";
        const cvPercent = hasMean && hasSd && mean > 0 && sd > 0 ? Number(((sd / mean) * 100).toFixed(2)) : null;

        let error = "";
        if (hasMean && (!Number.isFinite(mean) || mean < QC_LIMITS.MIN_MEAN || mean > QC_LIMITS.MAX_MEAN)) {
            error = `Mean phải nằm trong khoảng ${QC_LIMITS.MIN_MEAN} – ${QC_LIMITS.MAX_MEAN.toLocaleString("vi-VN")}.`;
        } else if (hasSd && (!Number.isFinite(sd) || sd < QC_LIMITS.MIN_SD)) {
            error = `SD phải lớn hơn hoặc bằng ${QC_LIMITS.MIN_SD}.`;
        } else if (hasMean && hasSd && mean > 0 && sd > Number((mean * QC_LIMITS.MAX_CV_RATIO).toFixed(4))) {
            error = `SD vượt quá 30% Mean (tối đa ${(mean * QC_LIMITS.MAX_CV_RATIO).toFixed(4)}). Hãy nhập lại để dải ±3SD không bị âm.`;
        } else if (newLotForm.expirationDate && newLotForm.expirationDate < tomorrowIso) {
            error = "Hạn sử dụng lô QC phải lớn hơn ngày hiện tại.";
        }
        return { cvPercent, error };
    }, [newLotForm.targetMean, newLotForm.targetStandardDeviation, newLotForm.expirationDate, tomorrowIso]);

    const runLivePreview = useMemo(() => {
        if (!selectedLotObj || measuredValue === "") return null;
        const val = Number(measuredValue);
        const mean = Number(selectedLotObj.targetMean);
        const sd = Number(selectedLotObj.targetStandardDeviation);
        if (!Number.isFinite(val) || !Number.isFinite(mean) || !Number.isFinite(sd) || sd <= 0) return null;

        const z = Number(((val - mean) / sd).toFixed(2));
        const absZ = Math.abs(z);
        const minPlausible = Number(Math.max(QC_LIMITS.MIN_MEASURED, mean - QC_LIMITS.MAX_ABS_ZSCORE * sd).toFixed(3));
        const maxPlausible = Number(Math.min(QC_LIMITS.MAX_MEASURED, mean + QC_LIMITS.MAX_ABS_ZSCORE * sd).toFixed(3));

        if (val < QC_LIMITS.MIN_MEASURED || val > QC_LIMITS.MAX_MEASURED || absZ > QC_LIMITS.MAX_ABS_ZSCORE) {
            return {
                z,
                invalid: true,
                cls: "alert-danger",
                text: `Vượt ngưỡng hợp lý ±${QC_LIMITS.MAX_ABS_ZSCORE} SD (${minPlausible} – ${maxPlausible} ${selectedLotObj.unit}). Vui lòng kiểm tra lại lỗi nhập liệu / dấu thập phân.`
            };
        }
        if (absZ > 3) {
            return { z, invalid: false, cls: "alert-danger", text: `Dự kiến: Vi phạm 1-3s (Z = ${z > 0 ? `+${z}` : z}s) — Sẽ khóa máy phân tích.` };
        }
        if (absZ > 2) {
            return { z, invalid: false, cls: "alert-warning", text: `Dự kiến: Cảnh báo 1-2s (Z = ${z > 0 ? `+${z}` : z}s) — Nằm trong dải 2SD – 3SD.` };
        }
        return { z, invalid: false, cls: "alert-success", text: `Dự kiến: Đạt chuẩn (Z = ${z > 0 ? `+${z}` : z}s).` };
    }, [selectedLotObj, measuredValue]);

    /**
     * Fetches QC control lots, KPI dashboard summary, and active Westgard violation flags in parallel.
     * Preserves the currently selected lot if it still exists, otherwise defaults to the first lot.
     * @returns {Promise<void>}
     */
    const loadLotsAndSummary = useCallback(async () => {
        setIsLoading(true);
        try {
            const [lotList, summaryData, flagsData] = await Promise.all([
                fetchQcLots(),
                fetchQcDashboardSummary(),
                fetchQcFlags()
            ]);
            const safeLotList = Array.isArray(lotList) ? lotList : [];
            setLots(safeLotList);
            if (summaryData) setSummary(summaryData);
            setFlags(Array.isArray(flagsData) ? flagsData : []);

            setSelectedLotId((prev) => {
                if (prev && safeLotList.some((l) => l.id === prev)) return prev;
                return safeLotList.length > 0 ? safeLotList[0].id : "";
            });
        } catch (error) {
            console.error("Failed to load QC data:", error);
            setQcError(formatApiError(error, "Không thể tải dữ liệu kiểm soát chất lượng."));
        } finally {
            setIsLoading(false);
        }
    }, []);

    /**
     * Loads Levey-Jennings chart control limits (±1SD, ±2SD, ±3SD) and plotted run points for a QC lot.
     * @param {string} lotId Target QC lot identifier.
     * @returns {Promise<void>}
     */
    const loadLeveyJennings = useCallback(async (lotId) => {
        if (!lotId) return;
        try {
            const data = await fetchLeveyJenningsData(lotId);
            setLjData(data);
        } catch (error) {
            console.error("Failed to load Levey-Jennings data:", error);
        }
    }, []);

    useEffect(() => {
        loadLotsAndSummary();
    }, [loadLotsAndSummary]);

    useEffect(() => {
        if (selectedLotId) loadLeveyJennings(selectedLotId);
    }, [selectedLotId, loadLeveyJennings]);

    /**
     * Submits a new IQC measurement run for Westgard multi-rule evaluation and refreshes the chart and KPI summary.
     * @param {React.FormEvent<HTMLFormElement>} e Form submit event.
     * @returns {Promise<void>}
     */
    const handleRecordRun = async (e) => {
        e.preventDefault();
        if (!selectedLotId || !measuredValue || runLivePreview?.invalid) return;

        setIsRecording(true);
        setRecordResult(null);
        setQcError("");
        try {
            const res = await recordQcRun({
                lotId: selectedLotId,
                measuredValue: Number(measuredValue),
                operatorName
            });
            setRecordResult(res);
            setMeasuredValue("");
            await Promise.all([loadLeveyJennings(selectedLotId), loadLotsAndSummary()]);
        } catch (err) {
            setQcError(formatApiError(err, "Không thể ghi nhận lần chạy QC."));
        } finally {
            setIsRecording(false);
        }
    };

    /**
     * Validates statistical bounds and creates a new IQC control lot, then selects it in the chart view.
     * @param {React.FormEvent<HTMLFormElement>} e Form submit event.
     * @returns {Promise<void>}
     */
    const handleCreateLot = async (e) => {
        e.preventDefault();
        if (lotValidation.error) {
            setQcError(lotValidation.error);
            return;
        }
        setIsCreatingLot(true);
        setQcError("");
        try {
            const created = await createQcLot({
                ...newLotForm,
                level: Number(newLotForm.level),
                targetMean: Number(newLotForm.targetMean),
                targetStandardDeviation: Number(newLotForm.targetStandardDeviation),
                expirationDate: newLotForm.expirationDate ? `${newLotForm.expirationDate}T00:00:00Z` : undefined
            });
            setShowCreateLotModal(false);
            setNewLotForm({ ...INITIAL_LOT_FORM, expirationDate: getFutureDateIso(365) });
            await loadLotsAndSummary();
            if (created?.id) setSelectedLotId(created.id);
            setQcSuccess(`Đã khởi tạo lô QC ${created?.lotNumber || ""} thành công.`);
        } catch (err) {
            setQcError(formatApiError(err, "Không thể tạo lô QC mới."));
        } finally {
            setIsCreatingLot(false);
        }
    };

    /**
     * Toggles the active/inactive status of an IQC control lot and reloads the lot table.
     * @param {string} lotId Target QC lot identifier.
     * @returns {Promise<void>}
     */
    const handleToggleStatus = async (lotId) => {
        setQcError("");
        try {
            await toggleQcLotStatus(lotId);
            await loadLotsAndSummary();
        } catch (err) {
            setQcError(formatApiError(err, "Không thể đổi trạng thái lô QC."));
        }
    };

    /**
     * Submits Manager CAPA corrective-action sign-off to unlock a Westgard-locked analyzer run (BR-098).
     * @param {React.FormEvent<HTMLFormElement>} e Form submit event.
     * @returns {Promise<void>}
     */
    const handleSignoff = async (e) => {
        e.preventDefault();
        if (!selectedRunForSignoff) return;

        setIsSigningOff(true);
        setQcError("");
        try {
            await signoffCorrectiveAction(selectedRunForSignoff.runId || selectedRunForSignoff.id, {
                operatorName,
                correctiveAction: correctiveActionNotes
            });
            setShowSignoffModal(false);
            setSelectedRunForSignoff(null);
            setCorrectiveActionNotes("");
            setQcSuccess("Đã ký duyệt biện pháp khắc phục (CAPA) và mở khóa máy phân tích.");
            await Promise.all([loadLeveyJennings(selectedLotId), loadLotsAndSummary()]);
        } catch (err) {
            setQcError(formatApiError(err, "Không thể ký xác nhận hành động khắc phục."));
        } finally {
            setIsSigningOff(false);
        }
    };

    const chartRenderData = useMemo(() => {
        if (!ljData?.points || ljData.points.length === 0) return null;

        const { mean, sd, points } = ljData;
        const width = 860;
        const height = 340;
        const padding = { top: 26, right: 32, bottom: 36, left: 72 };
        const plotWidth = width - padding.left - padding.right;
        const plotHeight = height - padding.top - padding.bottom;
        const yMin = mean - 3.5 * sd;
        const yMax = mean + 3.5 * sd;

        const getY = (val) => {
            const clamped = Math.max(yMin, Math.min(yMax, val));
            return padding.top + plotHeight - ((clamped - yMin) / (yMax - yMin)) * plotHeight;
        };

        const getX = (index) =>
            points.length <= 1
                ? padding.left + plotWidth / 2
                : padding.left + (index / (points.length - 1)) * plotWidth;

        const lines = [
            { label: "+3s", value: Number((mean + 3 * sd).toFixed(2)), color: "#dc2626", dash: "none", strokeWidth: 1.4 },
            { label: "+2s", value: Number((mean + 2 * sd).toFixed(2)), color: "#f59e0b", dash: "5 4", strokeWidth: 1.2 },
            { label: "+1s", value: Number((mean + 1 * sd).toFixed(2)), color: "#cbd5e1", dash: "2 3", strokeWidth: 1 },
            { label: "Mean", value: Number(mean.toFixed(2)), color: "#0f172a", dash: "none", strokeWidth: 1.8 },
            { label: "-1s", value: Number((mean - 1 * sd).toFixed(2)), color: "#cbd5e1", dash: "2 3", strokeWidth: 1 },
            { label: "-2s", value: Number((mean - 2 * sd).toFixed(2)), color: "#f59e0b", dash: "5 4", strokeWidth: 1.2 },
            { label: "-3s", value: Number((mean - 3 * sd).toFixed(2)), color: "#dc2626", dash: "none", strokeWidth: 1.4 }
        ];

        const coords = points.map((p, idx) => ({
            ...p,
            x: getX(idx),
            y: getY(p.measuredValue)
        }));

        return {
            width,
            height,
            padding,
            lines,
            coords,
            polylinePoints: coords.map((c) => `${c.x},${c.y}`).join(" "),
            getY
        };
    }, [ljData]);

    const lockedRunInChart = useMemo(() => {
        if (!Array.isArray(ljData?.points)) return null;
        return [...ljData.points].reverse().find((p) => Boolean(p.isLocked)) || null;
    }, [ljData]);

    const lockedFlagsCount = useMemo(
        () => flags.filter((f) => f.isLocked).length,
        [flags]
    );

    return (
        <div className="container-fluid py-2 px-md-4" style={{ maxWidth: 1380 }}>
            <header className="bms-page-header mb-3">
                <div className="bms-page-header-content">
                    <h1 className="bms-page-title mb-1">Kiểm soát chất lượng (IQC)</h1>
                    <p className="text-muted small mb-0">
                        Theo dõi biểu đồ Levey-Jennings, đánh giá quy tắc Westgard và mở khóa máy sau hiệu chuẩn.
                    </p>
                </div>
                <div className="bms-page-actions d-flex flex-wrap align-items-center gap-2">
                    <button
                        type="button"
                        className="btn btn-sm btn-primary rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1"
                        onClick={() => {
                            setRecordResult(null);
                            setShowRecordModal(true);
                        }}
                        id="btn-record-qc-run"
                    >
                        <TestTube2 size={14} /> Nhập kết quả QC
                    </button>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-primary rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1"
                        onClick={() => setShowCreateLotModal(true)}
                        id="btn-create-qc-lot"
                    >
                        <Plus size={14} /> Tạo lô QC
                    </button>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-3 d-inline-flex align-items-center gap-1"
                        onClick={loadLotsAndSummary}
                        disabled={isLoading}
                    >
                        <RefreshCw size={14} /> Làm mới
                    </button>
                </div>
            </header>

            {qcError && (
                <div className="alert alert-danger alert-dismissible fade show rounded-3 py-2 small mb-3 d-flex align-items-center gap-2" role="alert">
                    <AlertTriangle size={16} className="flex-shrink-0" />
                    <span>{qcError}</span>
                    <button type="button" className="btn-close" onClick={() => setQcError("")} />
                </div>
            )}

            {qcSuccess && (
                <div className="alert alert-success alert-dismissible fade show rounded-3 py-2 small mb-3 d-flex align-items-center gap-2" role="alert">
                    <CheckCircle2 size={16} className="flex-shrink-0" />
                    <span>{qcSuccess}</span>
                    <button type="button" className="btn-close" onClick={() => setQcSuccess("")} />
                </div>
            )}

            <div className="row g-3 mb-3">
                <div className="col-6 col-xl-3">
                    <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                        <div className="text-muted small fw-semibold">Tỷ lệ đạt chuẩn</div>
                        <div className="fs-3 fw-bold text-success font-monospace mt-1">{summary.inControlRate}%</div>
                        <div className="text-muted" style={{ fontSize: "12px" }}>Trong giới hạn kiểm soát</div>
                    </div>
                </div>
                <div className="col-6 col-xl-3">
                    <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                        <div className="text-muted small fw-semibold">Lô đang hoạt động</div>
                        <div className="fs-3 fw-bold text-primary font-monospace mt-1">{summary.activeLotsCount} lô</div>
                        <div className="text-muted" style={{ fontSize: "12px" }}>Tổng {lots.length} lô đã cấu hình</div>
                    </div>
                </div>
                <div className="col-6 col-xl-3">
                    <div className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100">
                        <div className="text-muted small fw-semibold">Cảnh báo (1-2s)</div>
                        <div className="fs-3 fw-bold text-warning font-monospace mt-1">{summary.activeWarningsCount}</div>
                        <div className="text-muted" style={{ fontSize: "12px" }}>Lệch trong dải 2SD – 3SD</div>
                    </div>
                </div>
                <div className="col-6 col-xl-3">
                    <div
                        className="card border-0 shadow-sm rounded-4 p-3 bg-white h-100"
                        style={{ cursor: "pointer" }}
                        onClick={() => setActiveTab("flags")}
                    >
                        <div className="text-muted small fw-semibold">Vi phạm / Khóa máy</div>
                        <div className="fs-3 fw-bold text-danger font-monospace mt-1">
                            {summary.activeRejectionsCount}
                            <span className="fs-6 fw-normal text-muted ms-1">({summary.lockedAnalyzersCount} khóa)</span>
                        </div>
                        <div className="text-muted" style={{ fontSize: "12px" }}>Nhấn để xem &amp; mở khóa</div>
                    </div>
                </div>
            </div>

            <div className="d-flex flex-wrap gap-2 mb-3">
                <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-3 d-inline-flex align-items-center gap-2 ${
                        activeTab === "chart" ? "btn-primary fw-semibold" : "btn-white bg-white border text-dark"
                    }`}
                    onClick={() => setActiveTab("chart")}
                >
                    <TrendingUp size={15} /> Biểu đồ Levey-Jennings
                </button>
                <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-3 d-inline-flex align-items-center gap-2 ${
                        activeTab === "lots" ? "btn-primary fw-semibold" : "btn-white bg-white border text-dark"
                    }`}
                    onClick={() => setActiveTab("lots")}
                >
                    <TestTube2 size={15} /> Danh sách lô QC ({lots.length})
                </button>
                <button
                    type="button"
                    className={`btn btn-sm rounded-pill px-3 d-inline-flex align-items-center gap-2 ${
                        activeTab === "flags" ? "btn-primary fw-semibold" : "btn-white bg-white border text-dark"
                    }`}
                    onClick={() => setActiveTab("flags")}
                >
                    <AlertTriangle size={15} /> Cảnh báo &amp; Khóa máy ({flags.length})
                    {lockedFlagsCount > 0 && (
                        <span className="badge bg-danger rounded-pill">{lockedFlagsCount} khóa</span>
                    )}
                </button>
            </div>

            {activeTab === "chart" && (
                <div className="d-flex flex-column gap-3">
                    <div className="card border-0 shadow-sm rounded-4 bg-white">
                        <div className="card-body p-3">
                            <div className="row g-3 align-items-center">
                                <div className="col-12 col-lg-5">
                                    <label className="small text-muted fw-semibold d-block mb-1">
                                        Lô kiểm chuẩn đang xem
                                    </label>
                                    <select
                                        className="form-select form-select-sm"
                                        value={selectedLotId}
                                        onChange={(e) => setSelectedLotId(e.target.value)}
                                        id="select-qc-lot"
                                    >
                                        {lots.map((l) => (
                                            <option key={l.id} value={l.id}>
                                                {l.analyteName} (Level {l.level}) — {l.lotNumber} · {l.instrumentId}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {ljData?.lot && (
                                    <div className="col-12 col-lg-7">
                                        <div className="row g-2 text-center small">
                                            <div className="col-3">
                                                <div className="text-muted">Mean (x̄)</div>
                                                <div className="fw-bold font-monospace text-dark">
                                                    {ljData.mean} {ljData.lot.unit}
                                                </div>
                                            </div>
                                            <div className="col-3 border-start">
                                                <div className="text-muted">1 SD</div>
                                                <div className="fw-bold font-monospace text-dark">
                                                    {ljData.sd} {ljData.lot.unit}
                                                </div>
                                            </div>
                                            <div className="col-3 border-start">
                                                <div className="text-muted">Dải ±2 SD</div>
                                                <div className="fw-semibold font-monospace text-warning">
                                                    {ljData.minus2SD} – {ljData.plus2SD}
                                                </div>
                                            </div>
                                            <div className="col-3 border-start">
                                                <div className="text-muted">Trạng thái</div>
                                                <span className={`badge rounded-pill ${ljData.isInControl ? "bg-success" : "bg-danger"}`}>
                                                    {ljData.isInControl ? "Đạt chuẩn" : "Đang khóa"}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {lockedRunInChart && (
                        <div className="alert alert-danger rounded-4 border-danger mb-0 py-2 px-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
                            <div className="d-flex align-items-center gap-2 small">
                                <Lock size={18} className="flex-shrink-0" />
                                <div>
                                    <strong>Máy {ljData?.lot?.instrumentId} đang bị khóa do vi phạm Westgard:</strong> Lần chạy #{lockedRunInChart.runNumber} đo {lockedRunInChart.measuredValue} (Z = {lockedRunInChart.zScore}s). Cần hiệu chuẩn lại và ký CAPA mở khóa.
                                </div>
                            </div>
                            {canSignoffUnlock ? (
                                <button
                                    type="button"
                                    className="btn btn-sm btn-danger rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1"
                                    onClick={() => {
                                        const matchingFlag = flags.find((f) => f.runId === lockedRunInChart.runId) || {
                                            ...lockedRunInChart,
                                            violatedRules: ["1_3s"]
                                        };
                                        setSelectedRunForSignoff(matchingFlag);
                                        setShowSignoffModal(true);
                                    }}
                                >
                                    <UserCheck size={14} /> Ký mở khóa ngay
                                </button>
                            ) : (
                                <span className="badge bg-white text-danger border border-danger rounded-pill px-3 py-1">
                                    Chờ Manager ký mở khóa (BR-098)
                                </span>
                            )}
                        </div>
                    )}

                    <div className="card border-0 shadow-sm rounded-4 bg-white">
                        <div className="px-3 py-2 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
                            <h2 className="h6 fw-bold mb-0 text-dark">
                                Biểu đồ Levey-Jennings — {ljData?.lot?.analyteName || "Chưa chọn lô"}
                            </h2>
                            <div className="d-flex flex-wrap align-items-center gap-3 small text-muted">
                                <span><span className="badge rounded-pill bg-success me-1">&bull;</span> Đạt (|Z| &le; 2s)</span>
                                <span><span className="badge rounded-pill bg-warning me-1">&bull;</span> Cảnh báo 1-2s</span>
                                <span><span className="badge rounded-pill bg-danger me-1">&bull;</span> Vi phạm / Khóa</span>
                            </div>
                        </div>

                        <div className="card-body p-3 text-center">
                            {!chartRenderData ? (
                                <div className="py-4 text-muted small">
                                    <Info size={28} className="mb-2 opacity-75" />
                                    <p className="mb-0">Chưa có lượt chạy QC nào cho lô này. Nhấn <strong>Nhập kết quả QC</strong> để ghi nhận.</p>
                                </div>
                            ) : (
                                <div className="table-responsive d-flex justify-content-center">
                                    <svg
                                        viewBox={`0 0 ${chartRenderData.width} ${chartRenderData.height}`}
                                        style={{ width: "100%", maxWidth: "920px", height: "auto" }}
                                    >
                                        {chartRenderData.lines.map((line, idx) => {
                                            const y = chartRenderData.getY(line.value);
                                            return (
                                                <g key={idx}>
                                                    <line
                                                        x1={chartRenderData.padding.left}
                                                        y1={y}
                                                        x2={chartRenderData.width - chartRenderData.padding.right}
                                                        y2={y}
                                                        stroke={line.color}
                                                        strokeWidth={line.strokeWidth}
                                                        strokeDasharray={line.dash}
                                                    />
                                                    <text
                                                        x={chartRenderData.padding.left - 8}
                                                        y={y + 4}
                                                        fill={line.color}
                                                        fontSize="11"
                                                        fontWeight="600"
                                                        textAnchor="end"
                                                    >
                                                        {line.label} ({line.value})
                                                    </text>
                                                </g>
                                            );
                                        })}

                                        <polyline
                                            fill="none"
                                            stroke="#1E60E6"
                                            strokeWidth="2"
                                            points={chartRenderData.polylinePoints}
                                        />

                                        {chartRenderData.coords.map((pt, idx) => {
                                            const isPass = pt.status === "PASS";
                                            const isWarn = pt.status === "WARNING_1_2S";
                                            const isReject = !isPass && !isWarn;
                                            const fill = isReject ? "#dc2626" : isWarn ? "#f59e0b" : "#10b981";
                                            return (
                                                <g key={pt.runId || idx}>
                                                    <circle
                                                        cx={pt.x}
                                                        cy={pt.y}
                                                        r={isReject ? "7" : "5"}
                                                        fill={fill}
                                                        stroke="#ffffff"
                                                        strokeWidth="2"
                                                        style={{ cursor: "pointer" }}
                                                    >
                                                        <title>
                                                            {`Lần chạy #${pt.runNumber}\nKết quả: ${pt.measuredValue} (Z = ${pt.zScore}s)\nĐánh giá: ${formatWestgardStatus(pt.status).label}\nKTV: ${pt.operatorName}\nThời gian: ${new Date(pt.timestamp).toLocaleString("vi-VN")}`}
                                                        </title>
                                                    </circle>
                                                    <text
                                                        x={pt.x}
                                                        y={chartRenderData.height - 12}
                                                        fill="#64748b"
                                                        fontSize="10.5"
                                                        textAnchor="middle"
                                                    >
                                                        #{pt.runNumber}
                                                    </text>
                                                </g>
                                            );
                                        })}
                                    </svg>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {activeTab === "lots" && (
                <div className="card border-0 shadow-sm rounded-4 bg-white overflow-hidden">
                    <div className="px-3 py-2 border-bottom bg-light d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <h2 className="h6 fw-bold mb-0 text-dark">Danh sách lô kiểm chuẩn ({filteredLots.length})</h2>
                        <div className="input-group input-group-sm" style={{ maxWidth: 280 }}>
                            <span className="input-group-text bg-white border-end-0 text-muted">
                                <Search size={14} />
                            </span>
                            <input
                                type="search"
                                className="form-control border-start-0"
                                placeholder="Tìm mã lô, chỉ số, máy..."
                                value={lotSearch}
                                onChange={(e) => setLotSearch(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="table-responsive">
                        <table className="table table-hover align-middle mb-0 small">
                            <thead className="table-light">
                                <tr>
                                    <th className="ps-3">Mã lô &amp; Tên mẫu</th>
                                    <th>Chỉ số</th>
                                    <th>Mức</th>
                                    <th>Máy phân tích</th>
                                    <th className="text-end">Mean / SD</th>
                                    <th>Hạn dùng</th>
                                    <th className="text-center">Trạng thái</th>
                                    <th className="text-end pe-3">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lotsPag.paginatedItems.map((lot) => (
                                    <tr key={lot.id}>
                                        <td className="ps-3">
                                            <div className="fw-bold font-monospace text-dark">{lot.lotNumber}</div>
                                            <div className="text-muted" style={{ fontSize: "12px" }}>{lot.controlName}</div>
                                        </td>
                                        <td>
                                            <span className="badge bg-light text-dark border">{lot.analyteName}</span>
                                        </td>
                                        <td>Level {lot.level}</td>
                                        <td className="font-monospace text-muted">{lot.instrumentId}</td>
                                        <td className="text-end font-monospace">
                                            <strong>{lot.targetMean}</strong> ± {lot.targetStandardDeviation} {lot.unit}
                                        </td>
                                        <td className="text-muted">
                                            {new Date(lot.expirationDate).toLocaleDateString("vi-VN")}
                                        </td>
                                        <td className="text-center">
                                            <span className={`badge rounded-pill ${lot.isActive ? "bg-success-subtle text-success border border-success-subtle" : "bg-secondary-subtle text-secondary"}`}>
                                                {lot.isActive ? "Đang dùng" : "Tạm dừng"}
                                            </span>
                                        </td>
                                        <td className="text-end pe-3">
                                            <div className="d-inline-flex gap-1">
                                                <button
                                                    type="button"
                                                    className="btn btn-outline-primary btn-sm rounded-pill px-2"
                                                    onClick={() => {
                                                        setSelectedLotId(lot.id);
                                                        setActiveTab("chart");
                                                    }}
                                                >
                                                    Biểu đồ
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`btn btn-sm rounded-pill px-2 ${lot.isActive ? "btn-outline-danger" : "btn-outline-success"}`}
                                                    onClick={() => handleToggleStatus(lot.id)}
                                                >
                                                    {lot.isActive ? "Tạm dừng" : "Kích hoạt"}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {filteredLots.length > 10 && (
                        <TablePagination
                            page={lotsPag.page}
                            totalPages={lotsPag.totalPages}
                            totalItems={lotsPag.totalItems}
                            pageSize={lotsPag.pageSize}
                            onPageChange={lotsPag.setPage}
                            onPageSizeChange={lotsPag.setPageSize}
                            itemLabel="lô QC"
                            compact
                        />
                    )}
                </div>
            )}

            {activeTab === "flags" && (
                <div className="card border-0 shadow-sm rounded-4 bg-white overflow-hidden">
                    <div className="px-3 py-2 border-bottom bg-light d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <h2 className="h6 fw-bold mb-0 text-dark">
                            Lịch sử cảnh báo sai lệch &amp; Khóa máy ({flags.length})
                            <span className="text-muted fw-normal small ms-2">(Quy tắc Westgard)</span>
                        </h2>
                        <span className="text-muted small">Quyền mở khóa máy: chỉ Manager (BR-098)</span>
                    </div>

                    {flags.length === 0 ? (
                        <div className="text-center py-5 text-muted small">
                            <CheckCircle2 size={32} className="text-success opacity-75 mb-2" />
                            <div>Không có cảnh báo sai lệch hoặc khóa máy nào.</div>
                        </div>
                    ) : (
                        <>
                            <div className="table-responsive">
                                <table className="table table-hover align-middle mb-0 small">
                                    <thead className="table-light">
                                        <tr>
                                            <th className="ps-3">Lần chạy / Thời gian</th>
                                            <th>Lô QC</th>
                                            <th className="text-end">Giá trị / Z-Score</th>
                                            <th className="text-center">Quy tắc</th>
                                            <th className="text-center">Trạng thái</th>
                                            <th>Chi tiết</th>
                                            <th className="text-end pe-3">Xử lý CAPA</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {qcFlagsPag.paginatedItems.map((flag) => (
                                            <tr key={flag.runId} className={flag.isLocked ? "table-danger bg-opacity-25" : ""}>
                                                <td className="ps-3">
                                                    <div className="fw-bold font-monospace text-dark">{flag.runId}</div>
                                                    <div className="text-muted" style={{ fontSize: "12px" }}>
                                                        {new Date(flag.evaluatedAt).toLocaleString("vi-VN")}
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className="badge bg-light text-dark border font-monospace">{flag.lotId}</span>
                                                </td>
                                                <td className="text-end font-monospace">
                                                    <strong>{flag.measuredValue}</strong>
                                                    <span className={`badge ms-2 ${Math.abs(flag.zScore) > 3 ? "bg-danger" : "bg-warning text-dark"}`}>
                                                        {flag.zScore > 0 ? `+${flag.zScore}` : flag.zScore}s
                                                    </span>
                                                </td>
                                                <td className="text-center">
                                                    {(Array.isArray(flag.violatedRules) ? flag.violatedRules : []).map((r) => (
                                                        <span key={r} className="badge bg-dark me-1">{formatRuleLabel(r)}</span>
                                                    ))}
                                                </td>
                                                <td className="text-center">
                                                    {flag.isLocked ? (
                                                        <span className="badge bg-danger rounded-pill d-inline-flex align-items-center gap-1">
                                                            <Lock size={12} /> Đang khóa
                                                        </span>
                                                    ) : (
                                                        <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill d-inline-flex align-items-center gap-1">
                                                            <Unlock size={12} /> Đã mở
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="text-muted" style={{ maxWidth: 260 }}>{flag.message}</td>
                                                <td className="text-end pe-3">
                                                    {flag.isLocked ? (
                                                        canSignoffUnlock ? (
                                                            <button
                                                                type="button"
                                                                className="btn btn-danger btn-sm rounded-pill px-3 d-inline-flex align-items-center gap-1"
                                                                onClick={() => {
                                                                    setSelectedRunForSignoff(flag);
                                                                    setShowSignoffModal(true);
                                                                }}
                                                            >
                                                                <UserCheck size={14} /> Ký mở khóa
                                                            </button>
                                                        ) : (
                                                            <span className="badge bg-light text-danger border rounded-pill px-2 py-1">
                                                                Chờ Manager
                                                            </span>
                                                        )
                                                    ) : (
                                                        <span className="text-success fw-semibold">Hoàn tất</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {flags.length > 10 && (
                                <TablePagination
                                    page={qcFlagsPag.page}
                                    totalPages={qcFlagsPag.totalPages}
                                    totalItems={qcFlagsPag.totalItems}
                                    pageSize={qcFlagsPag.pageSize}
                                    onPageChange={qcFlagsPag.setPage}
                                    onPageSizeChange={qcFlagsPag.setPageSize}
                                    itemLabel="cảnh báo"
                                    compact
                                />
                            )}
                        </>
                    )}
                </div>
            )}

            {showRecordModal && (
                <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: "rgba(15, 23, 42, 0.45)" }}>
                    <div className="modal-dialog modal-dialog-centered">
                        <div className="modal-content border-0 shadow rounded-4">
                            <div className="modal-header border-bottom">
                                <h5 className="modal-title h6 fw-bold text-dark d-flex align-items-center gap-2">
                                    <TestTube2 size={18} className="text-primary" /> Nhập kết quả chạy QC
                                </h5>
                                <button
                                    type="button"
                                    className="btn-close"
                                    onClick={() => {
                                        setShowRecordModal(false);
                                        setRecordResult(null);
                                    }}
                                />
                            </div>

                            <form onSubmit={handleRecordRun}>
                                <div className="modal-body">
                                    <div className="mb-3">
                                        <label className="form-label small fw-semibold text-dark">Lô kiểm chuẩn</label>
                                        <select
                                            className="form-select form-select-sm"
                                            value={selectedLotId}
                                            onChange={(e) => setSelectedLotId(e.target.value)}
                                            required
                                        >
                                            {lots.filter((l) => l.isActive).map((l) => (
                                                <option key={l.id} value={l.id}>
                                                    {l.analyteName} (Level {l.level}) — {l.lotNumber}
                                                </option>
                                            ))}
                                        </select>
                                        {selectedLotObj && (
                                            <div className="form-text">
                                                Đích: <strong>{selectedLotObj.targetMean} ± {selectedLotObj.targetStandardDeviation} {selectedLotObj.unit}</strong>{" "}
                                                (Đạt chuẩn: {(selectedLotObj.targetMean - 2 * selectedLotObj.targetStandardDeviation).toFixed(2)} – {(selectedLotObj.targetMean + 2 * selectedLotObj.targetStandardDeviation).toFixed(2)})
                                            </div>
                                        )}
                                    </div>

                                    <div className="mb-3">
                                        <label className="form-label small fw-semibold text-dark">Giá trị đo được</label>
                                        <input
                                            type="number"
                                            step="0.001"
                                            min={QC_LIMITS.MIN_MEASURED}
                                            max={QC_LIMITS.MAX_MEASURED}
                                            onKeyDown={(e) => ["-", "e", "E", "+"].includes(e.key) && e.preventDefault()}
                                            className={`form-control fw-bold font-monospace ${runLivePreview?.invalid ? "is-invalid" : ""}`}
                                            placeholder="Nhập số đo từ máy..."
                                            value={measuredValue}
                                            onChange={(e) => setMeasuredValue(e.target.value)}
                                            required
                                            autoFocus
                                        />
                                        {runLivePreview && (
                                            <div className={`alert ${runLivePreview.cls} py-1 px-2 small mt-2 mb-0 rounded-3`}>
                                                {runLivePreview.text}
                                            </div>
                                        )}
                                    </div>

                                    <div className="mb-3">
                                        <label className="form-label small fw-semibold text-dark">Người thực hiện</label>
                                        <input
                                            type="text"
                                            className="form-control form-control-sm"
                                            value={operatorName}
                                            onChange={(e) => setOperatorName(e.target.value)}
                                            required
                                        />
                                    </div>

                                    {recordResult && (
                                        <div className={`alert py-2 small mb-0 rounded-3 ${
                                            recordResult.isLocked
                                                ? "alert-danger"
                                                : recordResult.status === "WARNING_1_2S"
                                                    ? "alert-warning"
                                                    : "alert-success"
                                        }`}>
                                            <div className="fw-bold">
                                                {formatWestgardStatus(recordResult.status).label} (Z = {recordResult.zScore}s)
                                            </div>
                                            <div>{recordResult.message}</div>
                                        </div>
                                    )}
                                </div>

                                <div className="modal-footer border-top">
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-light border rounded-pill px-3"
                                        onClick={() => {
                                            setShowRecordModal(false);
                                            setRecordResult(null);
                                        }}
                                        disabled={isRecording}
                                    >
                                        Đóng
                                    </button>
                                    <button
                                        type="submit"
                                        className="btn btn-sm btn-primary rounded-pill px-4 fw-semibold"
                                        disabled={isRecording || Boolean(runLivePreview?.invalid)}
                                    >
                                        {isRecording ? "Đang đánh giá..." : "Ghi nhận & Đánh giá"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {showCreateLotModal && (
                <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: "rgba(15, 23, 42, 0.45)" }}>
                    <div className="modal-dialog modal-dialog-centered">
                        <div className="modal-content border-0 shadow rounded-4">
                            <div className="modal-header border-bottom">
                                <h5 className="modal-title h6 fw-bold text-dark d-flex align-items-center gap-2">
                                    <Plus size={18} className="text-primary" /> Khởi tạo lô kiểm chuẩn mới
                                </h5>
                                <button type="button" className="btn-close" onClick={() => setShowCreateLotModal(false)} />
                            </div>

                            <form onSubmit={handleCreateLot}>
                                <div className="modal-body">
                                    <div className="row g-2">
                                        <div className="col-sm-6">
                                            <label className="form-label small fw-semibold">Mã lô (Lot Number)</label>
                                            <input
                                                type="text"
                                                className="form-control form-control-sm"
                                                placeholder="LOT-GLU-2026C"
                                                value={newLotForm.lotNumber}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, lotNumber: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-sm-6">
                                            <label className="form-label small fw-semibold">Chỉ số xét nghiệm</label>
                                            <input
                                                type="text"
                                                className="form-control form-control-sm"
                                                placeholder="Glucose, ALT..."
                                                value={newLotForm.analyteName}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, analyteName: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-12">
                                            <label className="form-label small fw-semibold">Tên mẫu kiểm chuẩn</label>
                                            <input
                                                type="text"
                                                className="form-control form-control-sm"
                                                placeholder="Liquid Assayed Multiqual"
                                                value={newLotForm.controlName}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, controlName: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-sm-6">
                                            <label className="form-label small fw-semibold">Mức kiểm chuẩn</label>
                                            <select
                                                className="form-select form-select-sm"
                                                value={newLotForm.level}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, level: parseInt(e.target.value, 10) })}
                                            >
                                                <option value={1}>Level 1 — Bình thường</option>
                                                <option value={2}>Level 2 — Cao</option>
                                                <option value={3}>Level 3 — Thấp</option>
                                            </select>
                                        </div>
                                        <div className="col-sm-6">
                                            <label className="form-label small fw-semibold">Mã máy phân tích</label>
                                            <input
                                                type="text"
                                                className="form-control form-control-sm"
                                                value={newLotForm.instrumentId}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, instrumentId: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-4">
                                            <label className="form-label small fw-semibold">Mean (x̄)</label>
                                            <input
                                                type="number"
                                                step="0.001"
                                                min={QC_LIMITS.MIN_MEAN}
                                                max={QC_LIMITS.MAX_MEAN}
                                                onKeyDown={(e) => ["-", "e", "E", "+"].includes(e.key) && e.preventDefault()}
                                                className="form-control form-control-sm font-monospace"
                                                placeholder="5.5"
                                                value={newLotForm.targetMean}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, targetMean: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-4">
                                            <label className="form-label small fw-semibold">SD (σ)</label>
                                            <input
                                                type="number"
                                                step="0.001"
                                                min={QC_LIMITS.MIN_SD}
                                                max={newLotForm.targetMean ? Number((Number(newLotForm.targetMean) * QC_LIMITS.MAX_CV_RATIO).toFixed(4)) : QC_LIMITS.MAX_MEAN}
                                                onKeyDown={(e) => ["-", "e", "E", "+"].includes(e.key) && e.preventDefault()}
                                                className="form-control form-control-sm font-monospace"
                                                placeholder="0.25"
                                                value={newLotForm.targetStandardDeviation}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, targetStandardDeviation: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-4">
                                            <label className="form-label small fw-semibold">Đơn vị</label>
                                            <input
                                                type="text"
                                                className="form-control form-control-sm"
                                                placeholder="mmol/L"
                                                value={newLotForm.unit}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, unit: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-sm-6">
                                            <label className="form-label small fw-semibold">Hạn sử dụng</label>
                                            <input
                                                type="date"
                                                className="form-control form-control-sm"
                                                min={tomorrowIso}
                                                value={newLotForm.expirationDate}
                                                onChange={(e) => setNewLotForm({ ...newLotForm, expirationDate: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-sm-6 d-flex align-items-end">
                                            {lotValidation.cvPercent !== null && (
                                                <div className={`small px-2 py-1 rounded-3 w-100 border ${lotValidation.error ? "bg-danger-subtle text-danger border-danger" : "bg-light text-muted"}`}>
                                                    Hệ số biến thiên CV: <strong>{lotValidation.cvPercent}%</strong> (tối đa 30%)
                                                </div>
                                            )}
                                        </div>
                                        {lotValidation.error && (
                                            <div className="col-12">
                                                <div className="alert alert-danger py-1 px-2 small mb-0 rounded-3">
                                                    {lotValidation.error}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="modal-footer border-top">
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-light border rounded-pill px-3"
                                        onClick={() => setShowCreateLotModal(false)}
                                        disabled={isCreatingLot}
                                    >
                                        Hủy
                                    </button>
                                    <button
                                        type="submit"
                                        className="btn btn-sm btn-primary rounded-pill px-4 fw-semibold"
                                        disabled={isCreatingLot || Boolean(lotValidation.error)}
                                    >
                                        {isCreatingLot ? "Đang lưu..." : "Lưu lô QC"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {showSignoffModal && selectedRunForSignoff && (
                <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: "rgba(15, 23, 42, 0.45)" }}>
                    <div className="modal-dialog modal-dialog-centered">
                        <div className="modal-content border-0 shadow rounded-4">
                            <div className="modal-header border-bottom">
                                <h5 className="modal-title h6 fw-bold text-dark d-flex align-items-center gap-2">
                                    <Lock size={18} className="text-danger" /> Ký duyệt khắc phục (CAPA) &amp; Mở khóa máy
                                </h5>
                                <button
                                    type="button"
                                    className="btn-close"
                                    onClick={() => {
                                        setShowSignoffModal(false);
                                        setSelectedRunForSignoff(null);
                                    }}
                                />
                            </div>

                            <form onSubmit={handleSignoff}>
                                <div className="modal-body">
                                    <div className="alert alert-danger py-2 small rounded-3 mb-3">
                                        <div className="fw-bold">
                                            Lần chạy #{selectedRunForSignoff.runNumber || selectedRunForSignoff.runId}
                                        </div>
                                        <div>
                                            Vi phạm: <strong>{selectedRunForSignoff.violatedRules?.join(", ") || "1_3s"}</strong> (Z = {selectedRunForSignoff.zScore}s)
                                        </div>
                                    </div>

                                    <div className="mb-3">
                                        <label className="form-label small fw-semibold text-dark">Người ký mở khóa (Manager)</label>
                                        <input
                                            type="text"
                                            className="form-control form-control-sm"
                                            value={operatorName}
                                            onChange={(e) => setOperatorName(e.target.value)}
                                            required
                                        />
                                    </div>

                                    <div className="mb-2">
                                        <label className="form-label small fw-semibold text-dark d-flex justify-content-between">
                                            <span>Biện pháp khắc phục đã thực hiện <span className="text-danger">*</span></span>
                                            <span className="text-muted fw-normal">
                                                {correctiveActionNotes.trim().length}/10 ký tự tối thiểu
                                            </span>
                                        </label>
                                        <textarea
                                            className="form-control form-control-sm"
                                            rows="3"
                                            placeholder="Ví dụ: Đã hiệu chuẩn lại máy, thay chai thuốc thử mới và chạy lại QC đạt chuẩn."
                                            value={correctiveActionNotes}
                                            onChange={(e) => setCorrectiveActionNotes(e.target.value)}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="modal-footer border-top">
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-light border rounded-pill px-3"
                                        onClick={() => {
                                            setShowSignoffModal(false);
                                            setSelectedRunForSignoff(null);
                                        }}
                                        disabled={isSigningOff}
                                    >
                                        Hủy
                                    </button>
                                    <button
                                        type="submit"
                                        className="btn btn-sm btn-danger rounded-pill px-4 fw-semibold"
                                        disabled={isSigningOff || correctiveActionNotes.trim().length < 10}
                                    >
                                        {isSigningOff ? "Đang xử lý..." : "Xác nhận mở khóa máy"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
