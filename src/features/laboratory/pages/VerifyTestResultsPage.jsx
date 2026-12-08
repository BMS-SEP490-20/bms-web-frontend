/**
 * @file VerifyTestResultsPage.jsx
 * @description Giao diện Thẩm định kỹ thuật kết quả xét nghiệm (UC110 — Manager).
 * Hiển thị hàng đợi mẫu chờ thẩm định, bảng chỉ số đo, bảng kiểm kỹ thuật rút gọn
 * và thao tác xác nhận chuyển Bác sĩ phê duyệt (UC81) hoặc trả về KTV hiệu chỉnh.
 */

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
    CheckCircle2,
    AlertTriangle,
    RefreshCw,
    Undo2,
    FileCheck2,
    Search,
    ChevronDown,
    ChevronUp,
    ShieldCheck
} from "lucide-react";
import TablePagination, { usePagination } from "../../../components/ui/TablePagination";
import {
    fetchVerificationQueue,
    fetchVerificationDetails,
    verifyTestResult,
    returnTestResult
} from "../api/testResultVerificationApi";

const DEFAULT_COMMENT = "Đã kiểm tra kỹ thuật các chỉ số xét nghiệm, đủ điều kiện chuyển Bác sĩ phê duyệt.";

export default function VerifyTestResultsPage() {
    const { specimenId: routeSpecimenId } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();
    const initialSpecimenId = routeSpecimenId || searchParams.get("specimenId") || "";

    const currentUser = useMemo(() => {
        try {
            const raw = localStorage.getItem("bms_user") || localStorage.getItem("user");
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }, []);

    const [queue, setQueue] = useState([]);
    const [searchTerm, setSearchTerm] = useState("");
    const [queueLoading, setQueueLoading] = useState(true);
    const [selectedSpecimenId, setSelectedSpecimenId] = useState(initialSpecimenId);
    const [verificationData, setVerificationData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [alertMessage, setAlertMessage] = useState(null);
    const [verifierComment, setVerifierComment] = useState(DEFAULT_COMMENT);
    const [showChecklist, setShowChecklist] = useState(true);

    const [showReturnModal, setShowReturnModal] = useState(false);
    const [returnReason, setReturnReason] = useState("");
    const [returnError, setReturnError] = useState("");

    const filteredQueue = useMemo(() => {
        const kw = searchTerm.trim().toLowerCase();
        if (!kw) return queue;
        return queue.filter((item) =>
            [item.specimenId, item.patientName, item.packageName, item.orderId]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(kw))
        );
    }, [queue, searchTerm]);

    const queuePag = usePagination(filteredQueue, 8);

    const loadQueue = useCallback(async () => {
        setQueueLoading(true);
        try {
            const items = await fetchVerificationQueue();
            const safeItems = Array.isArray(items)
                ? items
                : (items?.data && Array.isArray(items.data) ? items.data : []);
            setQueue(safeItems);
            return safeItems;
        } catch (err) {
            console.error("Lỗi khi tải hàng đợi thẩm định:", err);
            setQueue([]);
            return [];
        } finally {
            setQueueLoading(false);
        }
    }, []);

    const loadVerificationDetails = useCallback(async (specimenId) => {
        if (!specimenId) {
            setVerificationData(null);
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const data = await fetchVerificationDetails(specimenId);
            setVerificationData(data);
            setVerifierComment(data?.verifierComment || DEFAULT_COMMENT);
        } catch (err) {
            console.error("Lỗi khi tải chi tiết thẩm định:", err);
            setVerificationData(null);
            setAlertMessage({ type: "danger", text: "Không thể tải chi tiết kết quả xét nghiệm." });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let mounted = true;
        loadQueue().then((items) => {
            if (!mounted) return;
            setSelectedSpecimenId((prev) => {
                if (prev) return prev;
                return items.length > 0 && items[0]?.specimenId ? items[0].specimenId : "";
            });
        });
        return () => {
            mounted = false;
        };
    }, [loadQueue]);

    useEffect(() => {
        if (selectedSpecimenId) {
            loadVerificationDetails(selectedSpecimenId);
        } else {
            setVerificationData(null);
            setLoading(false);
        }
    }, [selectedSpecimenId, loadVerificationDetails]);

    const handleSelectSpecimen = (id) => {
        setAlertMessage(null);
        setSelectedSpecimenId(id);
        setSearchParams(id ? { specimenId: id } : {});
    };

    const handleRefreshAll = async () => {
        setAlertMessage(null);
        const items = await loadQueue();
        if (selectedSpecimenId) {
            await loadVerificationDetails(selectedSpecimenId);
        } else if (items.length > 0 && items[0]?.specimenId) {
            handleSelectSpecimen(items[0].specimenId);
        }
    };

    const handleVerify = async () => {
        if (!selectedSpecimenId) return;
        if (!verifierComment || verifierComment.trim().length < 10) {
            setAlertMessage({
                type: "warning",
                text: "Vui lòng nhập ghi chú thẩm định tối thiểu 10 ký tự."
            });
            return;
        }

        setSubmitting(true);
        setAlertMessage(null);
        try {
            const res = await verifyTestResult(selectedSpecimenId, {
                verifierComment: verifierComment.trim()
            });

            if (typeof window !== "undefined") {
                const eventPayload = {
                    specimenId: selectedSpecimenId,
                    orderId: verificationData?.orderId || selectedSpecimenId,
                    patientName: verificationData?.patientName || "",
                    patientId: verificationData?.patientId || "",
                    status: "waiting_doctor_review",
                    timestamp: new Date().toISOString()
                };
                window.dispatchEvent(new CustomEvent("bms:test-result-verified", { detail: eventPayload }));
                localStorage.setItem("bms_last_verified_specimen", JSON.stringify(eventPayload));
            }

            setVerificationData((prev) => ({
                ...(prev || {}),
                ...(res.data || {}),
                status: "Verified",
                verifiedBy: currentUser?.fullName || currentUser?.name || "Trưởng Khoa Xét Nghiệm",
                verifiedAt: new Date().toISOString()
            }));

            setAlertMessage({
                type: "success",
                text: `Đã thẩm định kỹ thuật mẫu ${selectedSpecimenId} và chuyển sang Bác sĩ phê duyệt lâm sàng.`
            });
            await loadQueue();
        } catch (err) {
            console.error("Lỗi thẩm định kỹ thuật:", err);
            setAlertMessage({
                type: "danger",
                text: err.response?.data?.message || "Thẩm định kỹ thuật thất bại. Vui lòng thử lại."
            });
        } finally {
            setSubmitting(false);
        }
    };

    const handleReturnSubmit = async (e) => {
        e.preventDefault();
        if (!selectedSpecimenId) return;
        if (!returnReason || returnReason.trim().length < 10) {
            setReturnError("Vui lòng nhập lý do trả mẫu tối thiểu 10 ký tự.");
            return;
        }

        setSubmitting(true);
        setReturnError("");
        try {
            const res = await returnTestResult(selectedSpecimenId, {
                returnReason: returnReason.trim()
            });

            setVerificationData((prev) => ({
                ...(prev || {}),
                ...(res.data || {}),
                status: "ReturnedForCorrection",
                returnedReason: returnReason.trim()
            }));
            setShowReturnModal(false);
            setReturnReason("");
            setAlertMessage({
                type: "info",
                text: `Đã trả mẫu ${selectedSpecimenId} về Kỹ thuật viên để kiểm tra và hiệu chỉnh.`
            });
            await loadQueue();
        } catch (err) {
            console.error("Lỗi khi trả mẫu:", err);
            setReturnError(err.response?.data?.message || "Không thể trả mẫu về KTV. Vui lòng thử lại.");
        } finally {
            setSubmitting(false);
        }
    };

    const isVerified = ["verified", "approved"].includes(String(verificationData?.status || "").toLowerCase());
    const isReturned = ["returnedforcorrection", "rerun"].includes(String(verificationData?.status || "").toLowerCase());

    const checklistItems = useMemo(
        () => (Array.isArray(verificationData?.checklist) ? verificationData.checklist : []),
        [verificationData]
    );

    const resultItems = useMemo(
        () => (Array.isArray(verificationData?.testResultItems) ? verificationData.testResultItems : []),
        [verificationData]
    );

    const renderPriorityPill = (item) => {
        if (item.priority === "Urgent") {
            return <span className="badge bg-danger rounded-pill">Nguy kịch</span>;
        }
        if (item.flagCount > 0 || item.priority === "High") {
            return <span className="badge bg-warning text-dark rounded-pill">Bất thường</span>;
        }
        return <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill">Bình thường</span>;
    };

    const renderResultFlag = (flag) => {
        const f = String(flag || "Normal").toLowerCase();
        if (f === "critical" || f === "panic") {
            return <span className="badge bg-danger px-2 py-1">Nguy kịch</span>;
        }
        if (f === "high") {
            return <span className="badge bg-warning text-dark px-2 py-1">&uarr; Cao</span>;
        }
        if (f === "low") {
            return <span className="badge bg-info text-dark px-2 py-1">&darr; Thấp</span>;
        }
        return <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">Bình thường</span>;
    };

    const renderWorkflowStatus = () => {
        if (isVerified) {
            return (
                <span className="badge bg-success-subtle text-success border border-success-subtle px-3 py-2 rounded-pill">
                    <CheckCircle2 size={14} className="me-1" /> Đã thẩm định kỹ thuật
                </span>
            );
        }
        if (isReturned) {
            return (
                <span className="badge bg-warning-subtle text-dark border border-warning px-3 py-2 rounded-pill">
                    <Undo2 size={14} className="me-1" /> Đã trả KTV hiệu chỉnh
                </span>
            );
        }
        return (
            <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-3 py-2 rounded-pill">
                <FileCheck2 size={14} className="me-1" /> Chờ thẩm định
            </span>
        );
    };

    return (
        <div className="container-fluid py-2 px-md-4" style={{ maxWidth: 1380 }}>
            <header className="bms-page-header mb-3">
                <div className="bms-page-header-content">
                    <h1 className="bms-page-title mb-1">Thẩm định kỹ thuật kết quả</h1>
                    <p className="text-muted small mb-0">
                        Kiểm tra chỉ số xét nghiệm từ KTV và chuyển Bác sĩ phê duyệt lâm sàng.
                    </p>
                </div>
                <div className="bms-page-actions d-flex align-items-center gap-2">
                    <span className="badge bg-light text-dark border px-3 py-2 rounded-pill fw-semibold">
                        Chờ thẩm định: <strong className="text-primary">{queue.length}</strong>
                    </span>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-3 d-inline-flex align-items-center gap-1"
                        onClick={handleRefreshAll}
                        disabled={queueLoading}
                    >
                        <RefreshCw size={14} /> Làm mới
                    </button>
                </div>
            </header>

            {alertMessage && (
                <div
                    className={`alert alert-${alertMessage.type} alert-dismissible fade show d-flex align-items-center gap-2 mb-3 rounded-3 py-2`}
                    role="alert"
                >
                    {alertMessage.type === "success" ? (
                        <CheckCircle2 size={18} className="flex-shrink-0" />
                    ) : (
                        <AlertTriangle size={18} className="flex-shrink-0" />
                    )}
                    <div className="small">{alertMessage.text}</div>
                    <button type="button" className="btn-close" onClick={() => setAlertMessage(null)} />
                </div>
            )}

            <div className="row g-3 align-items-start">
                <div className="col-lg-4 col-xl-3">
                    <div className="card border-0 shadow-sm rounded-4 bg-white">
                        <div className="card-body p-3">
                            <div className="d-flex align-items-center justify-content-between mb-2">
                                <h2 className="h6 fw-bold mb-0 text-dark">Hàng đợi mẫu</h2>
                                <span className="text-muted small">{filteredQueue.length} mẫu</span>
                            </div>

                            <div className="input-group input-group-sm mb-3">
                                <span className="input-group-text bg-light border-end-0 text-muted">
                                    <Search size={14} />
                                </span>
                                <input
                                    type="search"
                                    className="form-control bg-light border-start-0"
                                    placeholder="Tìm mã mẫu, bệnh nhân..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>

                            {queueLoading ? (
                                <div className="text-center py-4 text-muted small">
                                    <div className="spinner-border spinner-border-sm text-primary me-2" role="status" />
                                    Đang tải hàng đợi...
                                </div>
                            ) : filteredQueue.length === 0 ? (
                                <div className="text-center py-4 text-muted small">
                                    <CheckCircle2 size={28} className="text-success opacity-75 mb-2" />
                                    <div>Không có mẫu chờ thẩm định.</div>
                                </div>
                            ) : (
                                <div className="d-flex flex-column gap-2">
                                    {queuePag.paginatedItems.map((item) => {
                                        const isActive = item.specimenId === selectedSpecimenId;
                                        return (
                                            <button
                                                key={item.specimenId}
                                                type="button"
                                                onClick={() => handleSelectSpecimen(item.specimenId)}
                                                className={`btn text-start p-2 px-3 rounded-3 border ${
                                                    isActive
                                                        ? "bg-primary-subtle border-primary text-dark shadow-sm"
                                                        : "bg-white border-light-subtle text-dark"
                                                }`}
                                            >
                                                <div className="d-flex align-items-center justify-content-between gap-2">
                                                    <span className="font-monospace fw-bold small text-primary">
                                                        {item.specimenId}
                                                    </span>
                                                    {renderPriorityPill(item)}
                                                </div>
                                                <div className="fw-semibold small mt-1 text-truncate">
                                                    {item.patientName || "Bệnh nhân"}
                                                </div>
                                                <div className="text-muted text-truncate" style={{ fontSize: "12px" }}>
                                                    {item.packageName || "Xét nghiệm lâm sàng"}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {filteredQueue.length > 8 && (
                            <TablePagination
                                page={queuePag.page}
                                totalPages={queuePag.totalPages}
                                totalItems={queuePag.totalItems}
                                pageSize={queuePag.pageSize}
                                onPageChange={queuePag.setPage}
                                onPageSizeChange={queuePag.setPageSize}
                                pageSizeOptions={[8, 16]}
                                itemLabel="mẫu"
                                compact
                            />
                        )}
                    </div>
                </div>

                <div className="col-lg-8 col-xl-9">
                    {!selectedSpecimenId ? (
                        <div className="card border-0 shadow-sm rounded-4 bg-white text-center py-5 px-4">
                            <CheckCircle2 size={36} className="text-success opacity-75 mx-auto mb-2" />
                            <h5 className="fw-bold text-dark mb-1">Chưa chọn mẫu xét nghiệm</h5>
                            <p className="text-muted small mb-0">
                                Chọn một mẫu ở danh sách bên trái để xem chỉ số đo và thực hiện thẩm định kỹ thuật.
                            </p>
                        </div>
                    ) : loading ? (
                        <div className="card border-0 shadow-sm rounded-4 bg-white text-center py-5">
                            <div className="spinner-border text-primary mx-auto mb-2" role="status" />
                            <div className="text-muted small">Đang tải chi tiết mẫu {selectedSpecimenId}...</div>
                        </div>
                    ) : (
                        <div className="d-flex flex-column gap-3">
                            {verificationData?.isPanic && (
                                <div className="alert alert-danger d-flex align-items-center gap-2 mb-0 rounded-3 py-2 border-danger">
                                    <AlertTriangle size={18} className="flex-shrink-0" />
                                    <div className="small">
                                        <strong>Cảnh báo giá trị nguy kịch (Panic Value):</strong> Mẫu có chỉ số vượt ngưỡng nguy hiểm, cần kiểm tra kỹ trước khi chuyển Bác sĩ.
                                    </div>
                                </div>
                            )}

                            <div className="card border-0 shadow-sm rounded-4 bg-white">
                                <div className="card-body p-3">
                                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 mb-2 border-bottom">
                                        <div>
                                            <span className="font-monospace fw-bold fs-5 text-primary me-2">
                                                {verificationData?.specimenId || selectedSpecimenId}
                                            </span>
                                            <span className="text-muted small">
                                                · Đơn: <strong>{verificationData?.orderId || "—"}</strong>
                                            </span>
                                        </div>
                                        {renderWorkflowStatus()}
                                    </div>

                                    <div className="row g-2 small">
                                        <div className="col-sm-4">
                                            <span className="text-muted d-block">Bệnh nhân</span>
                                            <strong className="text-dark">
                                                {verificationData?.patientName || "—"}
                                            </strong>
                                            {verificationData?.patientId && (
                                                <span className="text-muted ms-1">({verificationData.patientId})</span>
                                            )}
                                        </div>
                                        <div className="col-sm-5">
                                            <span className="text-muted d-block">Gói xét nghiệm</span>
                                            <strong className="text-dark">
                                                {verificationData?.packageName || "Xét nghiệm lâm sàng"}
                                            </strong>
                                        </div>
                                        <div className="col-sm-3">
                                            <span className="text-muted d-block">Thiết bị</span>
                                            <strong className="text-dark font-monospace">
                                                {verificationData?.deviceId || "—"}
                                            </strong>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="card border-0 shadow-sm rounded-4 bg-white overflow-hidden">
                                <div className="px-3 py-2 border-bottom bg-light d-flex align-items-center justify-content-between">
                                    <h2 className="h6 fw-bold mb-0 text-dark">
                                        Chỉ số xét nghiệm ({resultItems.length})
                                    </h2>
                                    {verificationData?.enteredAt && (
                                        <span className="text-muted small">
                                            Gửi lúc: {new Date(verificationData.enteredAt).toLocaleString("vi-VN")}
                                        </span>
                                    )}
                                </div>
                                <div className="table-responsive">
                                    <table className="table table-hover align-middle mb-0 small">
                                        <thead className="table-light">
                                            <tr>
                                                <th className="ps-3">Chỉ số</th>
                                                <th className="text-end">Kết quả</th>
                                                <th>Đơn vị</th>
                                                <th>Khoảng tham chiếu</th>
                                                <th className="text-end pe-3">Đánh giá</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {resultItems.length === 0 ? (
                                                <tr>
                                                    <td colSpan={5} className="text-center py-4 text-muted">
                                                        Chưa có dữ liệu chỉ số đo cho mẫu này.
                                                    </td>
                                                </tr>
                                            ) : (
                                                resultItems.map((item, idx) => {
                                                    const fl = String(item.flag || "Normal").toLowerCase();
                                                    const rowClass =
                                                        fl === "critical" || fl === "panic"
                                                            ? "table-danger"
                                                            : fl !== "normal"
                                                                ? "table-warning bg-opacity-25"
                                                                : "";
                                                    return (
                                                        <tr key={`${item.criterionCode}-${idx}`} className={rowClass}>
                                                            <td className="ps-3">
                                                                <div className="fw-semibold text-dark">
                                                                    {item.criterionName || item.criterionCode}
                                                                    <span className="text-muted font-monospace ms-2" style={{ fontSize: "11.5px" }}>
                                                                        {item.criterionCode}
                                                                    </span>
                                                                </div>
                                                                {item.notes && (
                                                                    <div className="text-muted" style={{ fontSize: "12px" }}>
                                                                        {item.notes}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="text-end fw-bold font-monospace fs-6">
                                                                {item.measuredValue}
                                                            </td>
                                                            <td className="text-secondary">{item.unit || "—"}</td>
                                                            <td className="text-muted font-monospace">
                                                                {item.referenceInterval || "—"}
                                                            </td>
                                                            <td className="text-end pe-3">
                                                                {renderResultFlag(item.flag)}
                                                            </td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {checklistItems.length > 0 && (
                                <div className="card border-0 shadow-sm rounded-4 bg-white">
                                    <button
                                        type="button"
                                        className="btn btn-link text-decoration-none text-dark w-100 d-flex align-items-center justify-content-between px-3 py-2"
                                        onClick={() => setShowChecklist((v) => !v)}
                                    >
                                        <span className="fw-bold small d-inline-flex align-items-center gap-2">
                                            <ShieldCheck size={16} className="text-primary" />
                                            Kiểm tra kỹ thuật ({checklistItems.length} hạng mục)
                                            {verificationData?.flagCount > 0 && (
                                                <span className="badge bg-warning text-dark rounded-pill">
                                                    {verificationData.flagCount} lưu ý
                                                </span>
                                            )}
                                        </span>
                                        {showChecklist ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                    </button>

                                    {showChecklist && (
                                        <div className="px-3 pb-3 pt-1 border-top">
                                            <div className="row g-2 mt-1">
                                                {checklistItems.map((item, idx) => {
                                                    const isWarn =
                                                        String(item.status || "").toLowerCase() === "flag" ||
                                                        item.statusType === "warn";
                                                    return (
                                                        <div key={idx} className="col-md-6">
                                                            <div
                                                                className={`p-2 rounded-3 border h-100 small ${
                                                                    isWarn
                                                                        ? "bg-warning-subtle border-warning"
                                                                        : "bg-light border-light-subtle"
                                                                }`}
                                                            >
                                                                <div className="d-flex align-items-center gap-1 fw-semibold text-dark">
                                                                    {isWarn ? (
                                                                        <AlertTriangle size={14} className="text-warning flex-shrink-0" />
                                                                    ) : (
                                                                        <CheckCircle2 size={14} className="text-success flex-shrink-0" />
                                                                    )}
                                                                    <span>{item.checkName}</span>
                                                                </div>
                                                                <div className="text-muted mt-1" style={{ fontSize: "12px" }}>
                                                                    {item.details}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="card border-0 shadow-sm rounded-4 bg-white">
                                <div className="card-body p-3">
                                    {isVerified ? (
                                        <div className="d-flex align-items-center gap-2 text-success small">
                                            <CheckCircle2 size={20} className="flex-shrink-0" />
                                            <div>
                                                <strong>Đã hoàn tất thẩm định kỹ thuật</strong> — Người thực hiện:{" "}
                                                <strong>{verificationData?.verifiedBy || currentUser?.fullName || "Trưởng Khoa"}</strong>
                                                {verificationData?.verifiedAt && (
                                                    <> · {new Date(verificationData.verifiedAt).toLocaleString("vi-VN")}</>
                                                )}
                                                . Kết quả đã chuyển sang Bác sĩ phê duyệt lâm sàng (UC81).
                                            </div>
                                        </div>
                                    ) : isReturned ? (
                                        <div className="d-flex align-items-center gap-2 text-dark small">
                                            <Undo2 size={18} className="text-warning flex-shrink-0" />
                                            <div>
                                                <strong>Đã trả về KTV hiệu chỉnh:</strong> {verificationData?.returnedReason || "—"}
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <label className="form-label fw-semibold small text-dark d-flex justify-content-between mb-1">
                                                <span>Ghi chú thẩm định kỹ thuật</span>
                                                <span className="text-muted fw-normal">
                                                    {verifierComment.trim().length}/10 ký tự tối thiểu
                                                </span>
                                            </label>
                                            <textarea
                                                className="form-control form-control-sm mb-3"
                                                rows="2"
                                                placeholder="Nhập nhận xét kỹ thuật trước khi chuyển Bác sĩ duyệt..."
                                                value={verifierComment}
                                                onChange={(e) => setVerifierComment(e.target.value)}
                                                disabled={submitting}
                                            />
                                            <div className="d-flex flex-wrap justify-content-end gap-2">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-warning text-dark rounded-pill px-3 d-inline-flex align-items-center gap-1"
                                                    onClick={() => {
                                                        setReturnReason("");
                                                        setReturnError("");
                                                        setShowReturnModal(true);
                                                    }}
                                                    disabled={submitting}
                                                >
                                                    <Undo2 size={15} /> Trả về KTV
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-primary rounded-pill px-4 fw-semibold d-inline-flex align-items-center gap-1"
                                                    onClick={handleVerify}
                                                    disabled={submitting}
                                                >
                                                    <FileCheck2 size={15} />
                                                    {submitting ? "Đang xử lý..." : "Xác nhận & Chuyển Bác sĩ"}
                                                </button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {showReturnModal && (
                <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: "rgba(15, 23, 42, 0.45)" }}>
                    <div className="modal-dialog modal-dialog-centered">
                        <div className="modal-content shadow border-0 rounded-4">
                            <div className="modal-header border-bottom">
                                <h5 className="modal-title h6 fw-bold text-dark d-flex align-items-center gap-2">
                                    <AlertTriangle size={18} className="text-warning" />
                                    Trả mẫu về Kỹ thuật viên
                                </h5>
                                <button type="button" className="btn-close" onClick={() => setShowReturnModal(false)} />
                            </div>
                            <form onSubmit={handleReturnSubmit}>
                                <div className="modal-body">
                                    <p className="text-muted small mb-2">
                                        Mẫu <strong>{selectedSpecimenId}</strong> sẽ được chuyển về hàng đợi KTV để kiểm tra và chạy lại.
                                    </p>
                                    {returnError && (
                                        <div className="alert alert-danger py-2 small mb-2">{returnError}</div>
                                    )}
                                    <label className="form-label small fw-semibold text-dark">
                                        Lý do yêu cầu hiệu chỉnh <span className="text-danger">*</span>
                                    </label>
                                    <textarea
                                        className="form-control form-control-sm"
                                        rows="3"
                                        placeholder="Nêu rõ chỉ số cần kiểm tra lại hoặc yêu cầu chạy lại mẫu..."
                                        value={returnReason}
                                        onChange={(e) => setReturnReason(e.target.value)}
                                        required
                                    />
                                    <div className="form-text">Tối thiểu 10 ký tự.</div>
                                </div>
                                <div className="modal-footer border-top">
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-light border rounded-pill px-3"
                                        onClick={() => setShowReturnModal(false)}
                                    >
                                        Hủy
                                    </button>
                                    <button
                                        type="submit"
                                        className="btn btn-sm btn-warning text-dark fw-semibold rounded-pill px-3"
                                        disabled={submitting}
                                    >
                                        {submitting ? "Đang xử lý..." : "Xác nhận trả mẫu"}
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
