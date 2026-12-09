/**
 * @file DispatchNotificationModal.jsx
 * @description Modal dialog for laboratory staff and clinicians to dispatch test result notifications and panic value alerts (UC60 / BR-183).
 * Supports selecting patients with completed test results directly from the MongoDB database.
 * Conforms to: Production Medical Standards, Clinical Emergency Escalation & AGENTS-DESIGN.md.
 */

import React, { useState, useEffect, useMemo } from "react";
import { Send, Mail, CheckCircle2, UserCheck, Search } from 'lucide-react';
import { fetchCompletedTestPatients } from "../api/testResultNotificationApi";

const CHANNELS = [
    { value: 3, label: "Thư Điện Tử (Email) - Trực Tiếp Qua SMTP" },
    { value: 5, label: "Tất Cả Kênh (Email + In-App + Push)" },
    { value: 1, label: "Thông Báo Ứng Dụng (In-App)" },
    { value: 4, label: "Thông Báo Đẩy (Mobile Push Notification)" }
];

/**
 * Modal dialog allowing doctors and laboratory staff to pick a doctor-approved test order
 * and dispatch a multi-channel result notification (Email, In-App, Mobile Push) to the patient.
 * @param {Object} props Component props.
 * @param {boolean} props.show Controls whether the modal is visible.
 * @param {Function} props.onHide Callback invoked to close the modal.
 * @param {Function} [props.onDispatchSuccess] Optional callback invoked after a notification is dispatched successfully.
 * @returns {JSX.Element|null} Rendered dispatch modal or `null` when hidden.
 */
export default function DispatchNotificationModal({ show, onHide, onDispatchSuccess }) {
    const [completedPatients, setCompletedPatients] = useState([]);
    const [selectedCompletedKey, setSelectedCompletedKey] = useState("");
    const [orderSearch, setOrderSearch] = useState("");
    const [loadingPatients, setLoadingPatients] = useState(false);

    const [testOrderId, setTestOrderId] = useState("");
    const [specimenBarcode, setSpecimenBarcode] = useState("");
    const [patientId, setPatientId] = useState("");
    const [patientName, setPatientName] = useState("");
    const [patientPhone, setPatientPhone] = useState("");
    const [patientEmail, setPatientEmail] = useState("");
    const [testPackageName, setTestPackageName] = useState("");

    const [channel, setChannel] = useState(3);
    const [priority, setPriority] = useState(1);
    const [title, setTitle] = useState("");
    const [message, setMessage] = useState("");

    const [submitting, setSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);

    /**
     * Builds a stable unique key for a doctor-approved order entry.
     * @param {Object} item Approved test order item.
     * @param {number} idx Array index.
     * @returns {string} Unique item key.
     */
    const buildItemKey = (item, idx) =>
        `${item?.testOrderId || ""}__${item?.specimenBarcode || ""}__${idx}`;

    const filteredCompletedOrders = useMemo(() => {
        const kw = orderSearch.trim().toLowerCase();
        return completedPatients
            .map((item, idx) => ({ item, key: buildItemKey(item, idx) }))
            .filter(({ item }) => {
                if (!kw) return true;
                const hay = [
                    item.patientName,
                    item.patientId,
                    item.testOrderId,
                    item.specimenBarcode,
                    item.testPackageName,
                    item.patientEmail
                ].filter(Boolean).join(" ").toLowerCase();
                return hay.includes(kw);
            });
    }, [completedPatients, orderSearch]);

    useEffect(() => {
        if (!show) return;

        let active = true;
        setLoadingPatients(true);
        setOrderSearch("");
        setErrorMessage(null);
        fetchCompletedTestPatients()
            .then((list) => {
                if (!active) return;
                const items = Array.isArray(list) ? list : [];
                setCompletedPatients(items);

                if (items.length > 0) {
                    const first = items[0];
                    applyPatientSelection(first);
                    setSelectedCompletedKey(buildItemKey(first, 0));
                } else {
                    setSelectedCompletedKey("");
                    setTestOrderId("");
                    setSpecimenBarcode("");
                    setPatientId("");
                    setPatientName("");
                    setPatientPhone("");
                    setPatientEmail("");
                    setTestPackageName("");
                    setTitle("");
                    setMessage("");
                }
            })
            .catch((err) => {
                if (active) {
                    setErrorMessage(err?.response?.data?.message || err?.message || "Không thể tải danh sách đơn xét nghiệm đã được Bác sĩ duyệt.");
                }
            })
            .finally(() => {
                if (active) setLoadingPatients(false);
            });

        return () => {
            active = false;
        };
    }, [show]);

    /**
     * Populates notification form fields from a selected doctor-approved order.
     * @param {Object} found Selected approved order payload.
     */
    const applyPatientSelection = (found) => {
        if (!found) return;
        setTestOrderId(found.testOrderId || "");
        setSpecimenBarcode(found.specimenBarcode || "");
        setPatientId(found.patientId || "");
        setPatientName(found.patientName || "");
        setPatientPhone(found.patientPhone || "");
        setPatientEmail(found.patientEmail || "");
        setTestPackageName(found.testPackageName || "");
        setPriority(1);
        setTitle(`Kết quả xét nghiệm đơn ${found.testOrderId} (${found.testPackageName || 'Xét nghiệm lâm sàng'}) đã được Bác sĩ duyệt`);
        setMessage(`Kính gửi quý khách ${found.patientName}, kết quả xét nghiệm đơn ${found.testOrderId} (${found.testPackageName || 'Xét nghiệm lâm sàng'}) đã được Bác sĩ phê duyệt y khoa và sẵn sàng để xem chi tiết.${found.conclusionNotes ? ' Kết luận: ' + found.conclusionNotes : ''}`);
    };

    /**
     * Handles clicking an approved order card in the searchable picker list.
     * @param {Object} item Approved test order item.
     * @param {string} key Stable item key.
     */
    const handleSelectCompletedItem = (item, key) => {
        setSelectedCompletedKey(key);
        applyPatientSelection(item);
    };

    /**
     * Submits the composed result notification payload to the backend dispatch endpoint
     * and notifies the parent page on success.
     * @param {React.FormEvent<HTMLFormElement>} e Form submission event.
     * @returns {Promise<void>}
     */
    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setErrorMessage(null);

        const payload = {
            testOrderId: testOrderId.trim(),
            specimenBarcode: specimenBarcode.trim() || undefined,
            patientId: patientId.trim(),
            patientName: patientName.trim(),
            patientPhone: patientPhone.trim() || undefined,
            patientEmail: patientEmail.trim() || undefined,
            testPackageName: testPackageName.trim() || undefined,
            channel: parseInt(channel, 10),
            priority: parseInt(priority, 10),
            isCriticalPanicValue: false,
            criticalParameters: [],
            requiresImmediateAction: false,
            title: title.trim() || undefined,
            message: message.trim() || undefined,
            clinicalRecommendation: undefined
        };

        try {
            await onDispatchSuccess(payload);
            onHide();
        } catch (err) {
            setErrorMessage(err.response?.data?.message || err.message || "Không thể phát thông báo.");
        } finally {
            setSubmitting(false);
        }
    };

    if (!show) return null;

    return (
        <div
            className="modal show d-block"
            tabIndex="-1"
            style={{ backgroundColor: "rgba(15, 23, 42, 0.6)", zIndex: 1050 }}
        >
            <div className="modal-dialog modal-dialog-centered modal-lg">
                <div className="modal-content shadow border-0">
                    <div
                        className="modal-header border-bottom"
                        style={{
                            backgroundColor: "#F8FAFC",
                            borderColor: "#E2E8F0",
                            color: "#0F172A"
                        }}
                    >
                        <h5 className="modal-title fw-bold d-flex align-items-center gap-2 fs-6">
                            <Send className="text-primary" size="1em" />
                            <span>Phát thông báo kết quả xét nghiệm</span>
                        </h5>
                        <button
                            type="button"
                            className="btn-close"
                            onClick={onHide}
                            disabled={submitting}
                        ></button>
                    </div>

                    <form onSubmit={handleSubmit}>
                        <div className="modal-body p-2" style={{ maxHeight: "80vh", overflowY: "auto" }}>
                            {errorMessage && (
                                <div className="alert alert-danger py-2 small mb-3">
                                    {errorMessage}
                                </div>
                            )}

                            <div className="p-3 rounded-4 border mb-4" style={{ backgroundColor: "#F8FAFC", borderColor: "#E2E8F0" }}>
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                                    <label className="form-label text-primary fw-bold small mb-0 d-flex align-items-center gap-2">
                                        <UserCheck size={16} />
                                        <span>Chọn đơn xét nghiệm đã duyệt kết quả</span>
                                    </label>
                                    {loadingPatients ? (
                                        <div className="d-flex align-items-center gap-1 text-muted small">
                                            <span className="spinner-border spinner-border-sm text-primary" role="status"></span>
                                            <span>Đang tải...</span>
                                        </div>
                                    ) : (
                                        <span
                                            className="fw-semibold"
                                            style={{
                                                fontSize: "12px",
                                                color: "#1D4ED8",
                                                backgroundColor: "#EFF6FF",
                                                border: "1px solid #BFDBFE",
                                                borderRadius: "9999px",
                                                padding: "2px 10px"
                                            }}
                                        >
                                            {filteredCompletedOrders.length} / {completedPatients.length} đơn
                                        </span>
                                    )}
                                </div>

                                {completedPatients.length > 0 && (
                                    <div className="input-group mb-3">
                                        <span
                                            className="input-group-text bg-white text-muted"
                                            style={{
                                                borderColor: "#CBD5E1",
                                                borderRight: 0,
                                                borderRadius: "12px 0 0 12px",
                                                paddingLeft: "14px",
                                                paddingRight: "8px",
                                                height: "42px"
                                            }}
                                        >
                                            <Search size={16} />
                                        </span>
                                        <input
                                            type="text"
                                            className="form-control bg-white shadow-none"
                                            style={{
                                                borderColor: "#CBD5E1",
                                                borderLeft: 0,
                                                borderRadius: "0 12px 12px 0",
                                                paddingLeft: "6px",
                                                height: "42px",
                                                fontSize: "14px"
                                            }}
                                            placeholder="Tìm nhanh theo tên bệnh nhân, mã đơn, barcode hoặc gói xét nghiệm..."
                                            value={orderSearch}
                                            onChange={(e) => setOrderSearch(e.target.value)}
                                        />
                                    </div>
                                )}

                                <div
                                    className="d-flex flex-column gap-2 pe-1"
                                    style={{ maxHeight: "230px", overflowY: "auto" }}
                                >
                                    {loadingPatients ? (
                                        <div className="text-center py-3 text-muted small bg-white rounded-3 border">
                                            Đang tải danh sách đơn xét nghiệm đã được Bác sĩ duyệt...
                                        </div>
                                    ) : filteredCompletedOrders.length === 0 ? (
                                        <div className="text-center py-3 text-muted small bg-white rounded-3 border">
                                            {completedPatients.length === 0
                                                ? "Chưa có đơn xét nghiệm nào được Bác sĩ duyệt kết quả."
                                                : "Không tìm thấy đơn xét nghiệm phù hợp với từ khóa."}
                                        </div>
                                    ) : (
                                        filteredCompletedOrders.map(({ item, key }) => {
                                            const isSelected = selectedCompletedKey === key;
                                            return (
                                                <button
                                                    key={key}
                                                    type="button"
                                                    onClick={() => handleSelectCompletedItem(item, key)}
                                                    className="w-100 text-start px-3 py-2 rounded-3"
                                                    style={{
                                                        cursor: "pointer",
                                                        backgroundColor: isSelected ? "#EFF6FF" : "#FFFFFF",
                                                        border: isSelected ? "1.5px solid #2563EB" : "1px solid #E2E8F0",
                                                        boxShadow: isSelected ? "0 0 0 2px rgba(37, 99, 235, 0.1)" : "none",
                                                        transition: "border-color 0.15s ease, background-color 0.15s ease"
                                                    }}
                                                >
                                                    <div className="d-flex align-items-center justify-content-between gap-2">
                                                        <div className="d-flex flex-wrap align-items-center gap-2 min-w-0">
                                                            <span className="fw-bold text-dark" style={{ fontSize: "13.5px" }}>
                                                                {item.patientName}
                                                            </span>
                                                            <span
                                                                className="font-monospace"
                                                                style={{
                                                                    fontSize: "11px",
                                                                    color: "#475569",
                                                                    backgroundColor: "#F1F5F9",
                                                                    border: "1px solid #E2E8F0",
                                                                    borderRadius: "6px",
                                                                    padding: "1px 7px"
                                                                }}
                                                            >
                                                                {item.patientId}
                                                            </span>
                                                            <span
                                                                className="font-monospace fw-semibold"
                                                                style={{
                                                                    fontSize: "11px",
                                                                    color: "#1D4ED8",
                                                                    backgroundColor: "#FFFFFF",
                                                                    border: "1px solid #BFDBFE",
                                                                    borderRadius: "6px",
                                                                    padding: "1px 7px"
                                                                }}
                                                            >
                                                                {item.testOrderId}
                                                            </span>
                                                        </div>
                                                        {isSelected && (
                                                            <span
                                                                className="d-inline-flex align-items-center gap-1 fw-semibold flex-shrink-0"
                                                                style={{
                                                                    fontSize: "11px",
                                                                    color: "#FFFFFF",
                                                                    backgroundColor: "#2563EB",
                                                                    borderRadius: "9999px",
                                                                    padding: "2px 9px"
                                                                }}
                                                            >
                                                                <CheckCircle2 size={12} /> Đang chọn
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="d-flex align-items-center justify-content-between gap-3 mt-1" style={{ fontSize: "12px" }}>
                                                        <span className="text-dark text-truncate" style={{ minWidth: 0 }} title={item.testPackageName || "Xét nghiệm lâm sàng"}>
                                                            {item.testPackageName || "Xét nghiệm lâm sàng"}
                                                        </span>
                                                        {item.patientEmail && (
                                                            <span className="text-muted d-inline-flex align-items-center gap-1 text-nowrap flex-shrink-0">
                                                                <Mail size={12} /> {item.patientEmail}
                                                            </span>
                                                        )}
                                                    </div>
                                                </button>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            <div className="row g-3 mb-3">
                                <div className="col-12 col-md-6">
                                    <label className="form-label text-dark fw-semibold small">
                                        Mã Đơn Xét Nghiệm <span className="text-danger">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        className="form-control font-monospace bg-light text-secondary"
                                        value={testOrderId}
                                        readOnly
                                        tabIndex={-1}
                                        style={{ cursor: "not-allowed" }}
                                        required
                                    />
                                </div>
                                <div className="col-12 col-md-6">
                                    <label className="form-label text-dark fw-semibold small">
                                        Mã Vạch Mẫu (Specimen Barcode)
                                    </label>
                                    <input
                                        type="text"
                                        className="form-control font-monospace bg-light text-secondary"
                                        value={specimenBarcode}
                                        readOnly
                                        tabIndex={-1}
                                        style={{ cursor: "not-allowed" }}
                                        placeholder="BC-xxx hoặc SMP-xxx"
                                    />
                                </div>
                            </div>

                            <div className="row g-3 mb-3">
                                <div className="col-12 col-md-4">
                                    <label className="form-label text-dark fw-semibold small">
                                        Mã Bệnh Nhân <span className="text-danger">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        className="form-control font-monospace bg-light text-secondary"
                                        value={patientId}
                                        readOnly
                                        tabIndex={-1}
                                        style={{ cursor: "not-allowed" }}
                                        required
                                    />
                                </div>
                                <div className="col-12 col-md-8">
                                    <label className="form-label text-dark fw-semibold small">
                                        Họ Tên Bệnh Nhân <span className="text-danger">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        className="form-control bg-light text-secondary"
                                        value={patientName}
                                        readOnly
                                        tabIndex={-1}
                                        style={{ cursor: "not-allowed" }}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="row g-3 mb-3">
                                <div className="col-12 col-md-6">
                                    <label className="form-label text-dark fw-semibold small">
                                        Số Điện Thoại
                                    </label>
                                    <input
                                        type="tel"
                                        className="form-control font-monospace bg-light text-secondary"
                                        value={patientPhone}
                                        readOnly
                                        tabIndex={-1}
                                        style={{ cursor: "not-allowed" }}
                                        placeholder="0912345678"
                                    />
                                </div>
                                <div className="col-12 col-md-6">
                                    <label className="form-label text-dark fw-semibold small">
                                        Email Nhận Thông Báo
                                    </label>
                                    <input
                                        type="email"
                                        className="form-control bg-light text-secondary"
                                        value={patientEmail}
                                        readOnly
                                        tabIndex={-1}
                                        style={{ cursor: "not-allowed" }}
                                        placeholder="patient@example.com"
                                    />
                                </div>
                            </div>

                            <div className="mb-3">
                                <label className="form-label text-dark fw-semibold small">
                                    Tên Gói Xét Nghiệm
                                </label>
                                <input
                                    type="text"
                                    className="form-control bg-light text-secondary"
                                    value={testPackageName}
                                    readOnly
                                    tabIndex={-1}
                                    style={{ cursor: "not-allowed" }}
                                    placeholder="Tên gói xét nghiệm lâm sàng"
                                />
                            </div>

                            <div className="row g-3 mb-3">
                                <div className="col-12 col-md-7">
                                    <label className="form-label text-dark fw-semibold small">
                                        Kênh Truyền Thông Báo <span className="text-danger">*</span>
                                    </label>
                                    <select
                                        className="form-select"
                                        value={channel}
                                        onChange={(e) => setChannel(Number(e.target.value))}
                                    >
                                        {CHANNELS.map((ch) => (
                                            <option key={ch.value} value={ch.value}>
                                                {ch.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="col-12 col-md-5">
                                    <label className="form-label text-dark fw-semibold small">
                                        Mức Độ Ưu Tiên
                                    </label>
                                    <select
                                        className="form-select"
                                        value={priority}
                                        onChange={(e) => setPriority(Number(e.target.value))}
                                    >
                                        <option value={1}>Bình Thường (Normal)</option>
                                        <option value={2}>Ưu Tiên Cao (High)</option>
                                        <option value={3}>Khẩn Cấp (Urgent)</option>
                                    </select>
                                </div>
                            </div>

                            <div className="mb-3">
                                <label className="form-label text-dark fw-semibold small">
                                    Tiêu Đề Thông Báo
                                </label>
                                <input
                                    type="text"
                                    className="form-control bg-light text-secondary"
                                    value={title}
                                    readOnly
                                    tabIndex={-1}
                                    style={{ cursor: "not-allowed" }}
                                    placeholder="Tự động kết xuất theo đơn xét nghiệm đã duyệt"
                                />
                            </div>

                            <div className="mb-3">
                                <label className="form-label text-dark fw-semibold small">
                                    Nội Dung Thông Báo
                                </label>
                                <textarea
                                    className="form-control bg-light text-secondary"
                                    rows="3"
                                    value={message}
                                    readOnly
                                    tabIndex={-1}
                                    style={{ cursor: "not-allowed" }}
                                    placeholder="Tự động kết xuất từ kết luận y khoa của Bác sĩ"
                                ></textarea>
                            </div>
                        </div>

                        <div className="modal-footer bg-light py-2 px-3">
                            <button
                                type="button"
                                className="btn btn-outline-secondary"
                                onClick={onHide}
                                disabled={submitting}
                            >
                                Hủy Bỏ
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary d-flex align-items-center gap-2 shadow-xs"
                                disabled={submitting || completedPatients.length === 0}
                            >
                                {submitting ? (
                                    <>
                                        <span className="spinner-border spinner-border-sm" role="status"></span>
                                        <span>Đang phát thông báo...</span>
                                    </>
                                ) : (
                                    <>
                                        <Send size="1em" />
                                        <span>Gửi Thông Báo Ngay</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
