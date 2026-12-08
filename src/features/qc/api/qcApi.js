/**
 * @file qcApi.js
 * @description API client for UC73 Laboratory Internal Quality Control (IQC) & Westgard Multi-Rule Evaluation.
 * Handles QC Lots CRUD, Levey-Jennings plotting datasets, Westgard evaluation,
 * analyzer locking, and corrective action sign-offs against the real backend API.
 */

let apiInstance = null;

async function getApi() {
    if (apiInstance) return apiInstance;
    const mod = await import("../../../config/api.js");
    apiInstance = mod.default || mod;
    return apiInstance;
}

function extractQcError(err, fallbackMessage) {
    const status = err?.response?.status;
    const apiMsg = err?.response?.data?.message || err?.response?.data?.title;
    if (status === 401 || status === 403) {
        return new Error(apiMsg || "Bạn không có quyền thực hiện thao tác QC này.");
    }
    return new Error(apiMsg || err?.message || fallbackMessage);
}

/**
 * Fetch all QC Lots with optional filtering.
 */
export async function fetchQcLots(params = {}) {
    const api = await getApi();
    try {
        const res = await api.get("/qc/lots", { params });
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || "Không thể tải danh sách lô QC.");
    } catch (err) {
        throw extractQcError(err, "Không thể tải danh sách lô QC.");
    }
}

/**
 * Get QC Lot by ID.
 */
export async function getQcLotById(lotId) {
    const api = await getApi();
    try {
        const res = await api.get(`/qc/lots/${lotId}`);
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || `Không tìm thấy lô QC ${lotId}`);
    } catch (err) {
        throw extractQcError(err, `Không thể tải thông tin lô QC ${lotId}`);
    }
}

/**
 * Clinical IQC validation constants aligned with backend QcService (ISO 15189 / CLSI C24-A3).
 * @type {Readonly<{MIN_MEAN: number, MAX_MEAN: number, MIN_SD: number, MAX_CV_RATIO: number, MIN_MEASURED: number, MAX_MEASURED: number, MAX_ABS_ZSCORE: number}>}
 */
export const QC_LIMITS = Object.freeze({
    MIN_MEAN: 0.001,
    MAX_MEAN: 100000,
    MIN_SD: 0.0001,
    MAX_CV_RATIO: 0.3,
    MIN_MEASURED: 0.001,
    MAX_MEASURED: 100000,
    MAX_ABS_ZSCORE: 10
});

/**
 * Create a new QC Lot after validating clinical statistical bounds.
 * @param {Object} dto QC lot payload.
 * @returns {Promise<Object>} Created QC lot DTO.
 */
export async function createQcLot(dto) {
    const mean = Number(dto.targetMean);
    const sd = Number(dto.targetStandardDeviation);
    const level = Number(dto.level);

    if (!dto.lotNumber?.trim()) throw new Error("Mã số lô (Lot Number) không được để trống.");
    if (!dto.controlName?.trim()) throw new Error("Tên mẫu kiểm chuẩn không được để trống.");
    if (!dto.analyteName?.trim()) throw new Error("Tên chỉ số xét nghiệm không được để trống.");
    if (!dto.instrumentId?.trim()) throw new Error("Mã máy phân tích không được để trống.");
    if (!dto.unit?.trim()) throw new Error("Đơn vị đo không được để trống.");
    if (!Number.isInteger(level) || level < 1 || level > 3) {
        throw new Error("Mức kiểm chuẩn (Level) phải nằm trong khoảng 1 đến 3.");
    }
    if (!Number.isFinite(mean) || mean < QC_LIMITS.MIN_MEAN || mean > QC_LIMITS.MAX_MEAN) {
        throw new Error(`Giá trị trung bình đích (Mean) phải nằm trong khoảng ${QC_LIMITS.MIN_MEAN} đến ${QC_LIMITS.MAX_MEAN.toLocaleString("vi-VN")}.`);
    }
    if (!Number.isFinite(sd) || sd < QC_LIMITS.MIN_SD) {
        throw new Error(`Độ lệch chuẩn đích (SD) phải lớn hơn hoặc bằng ${QC_LIMITS.MIN_SD}.`);
    }
    const maxAllowedSd = Number((mean * QC_LIMITS.MAX_CV_RATIO).toFixed(4));
    if (sd > maxAllowedSd) {
        throw new Error(`Độ lệch chuẩn (SD) không được vượt quá 30% Mean (tối đa ${maxAllowedSd}) để đảm bảo dải ±3SD hợp lệ.`);
    }
    if (dto.expirationDate) {
        const expDate = new Date(dto.expirationDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (Number.isNaN(expDate.getTime()) || expDate <= today) {
            throw new Error("Hạn sử dụng lô QC phải lớn hơn ngày hiện tại.");
        }
    }

    const payload = {
        ...dto,
        lotNumber: dto.lotNumber.trim().toUpperCase(),
        controlName: dto.controlName.trim(),
        analyteName: dto.analyteName.trim(),
        instrumentId: dto.instrumentId.trim(),
        unit: dto.unit.trim(),
        level,
        targetMean: mean,
        targetStandardDeviation: sd
    };

    const api = await getApi();
    try {
        const res = await api.post("/qc/lots", payload);
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || "Tạo lô QC mới thất bại.");
    } catch (err) {
        throw extractQcError(err, "Tạo lô QC mới thất bại.");
    }
}

/**
 * Update an existing QC Lot.
 */
export async function updateQcLot(lotId, dto) {
    const api = await getApi();
    try {
        const res = await api.put(`/qc/lots/${lotId}`, dto);
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || `Cập nhật lô QC ${lotId} thất bại.`);
    } catch (err) {
        throw extractQcError(err, `Cập nhật lô QC ${lotId} thất bại.`);
    }
}

/**
 * Toggle Active status of a QC Lot.
 */
export async function toggleQcLotStatus(lotId) {
    const api = await getApi();
    try {
        const res = await api.post(`/qc/lots/${lotId}/toggle-status`);
        if (res.data?.success) {
            return res.data.isActive;
        }
        throw new Error(res.data?.message || "Thay đổi trạng thái lô QC thất bại.");
    } catch (err) {
        throw extractQcError(err, "Thay đổi trạng thái lô QC thất bại.");
    }
}

/**
 * Record an analytical IQC measurement run and evaluate Westgard rules.
 * @param {Object} dto Run payload containing lotId, measuredValue, and operatorName.
 * @returns {Promise<Object>} Westgard evaluation result.
 */
export async function recordQcRun(dto) {
    const measured = Number(dto.measuredValue);
    if (!dto.lotId) throw new Error("Mã lô QC không được để trống.");
    if (!dto.operatorName?.trim()) throw new Error("Người thực hiện không được để trống.");
    if (!Number.isFinite(measured) || measured < QC_LIMITS.MIN_MEASURED || measured > QC_LIMITS.MAX_MEASURED) {
        throw new Error(`Giá trị đo phải nằm trong khoảng ${QC_LIMITS.MIN_MEASURED} đến ${QC_LIMITS.MAX_MEASURED.toLocaleString("vi-VN")}.`);
    }

    const api = await getApi();
    try {
        const res = await api.post("/qc/runs/record", {
            ...dto,
            measuredValue: measured,
            operatorName: dto.operatorName.trim()
        });
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || "Ghi nhận lần chạy QC thất bại.");
    } catch (err) {
        throw extractQcError(err, "Ghi nhận lần chạy QC thất bại.");
    }
}

/**
 * Fetch Levey-Jennings chart dataset.
 */
export async function fetchLeveyJenningsData(lotId) {
    const api = await getApi();
    try {
        const res = await api.get(`/qc/levey-jennings/${lotId}`);
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || `Không thể tải biểu đồ Levey-Jennings cho lô ${lotId}.`);
    } catch (err) {
        throw extractQcError(err, `Không thể tải biểu đồ Levey-Jennings cho lô ${lotId}.`);
    }
}

/**
 * Sign off on corrective action (CAPA) for an out-of-control run (Manager only — BR-098).
 * @param {string} runId QC run identifier.
 * @param {Object} dto Payload containing operatorName and correctiveAction (min 10 chars).
 * @returns {Promise<Object>} Updated QC evaluation result.
 */
export async function signoffCorrectiveAction(runId, dto) {
    if (!dto.operatorName?.trim()) throw new Error("Họ tên nhân viên ký duyệt không được để trống.");
    if (!dto.correctiveAction?.trim() || dto.correctiveAction.trim().length < 10) {
        throw new Error("Ghi chú biện pháp khắc phục (CAPA) phải đạt tối thiểu 10 ký tự.");
    }

    const api = await getApi();
    try {
        const res = await api.post(`/qc/runs/${runId}/signoff`, {
            operatorName: dto.operatorName.trim(),
            correctiveAction: dto.correctiveAction.trim()
        });
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || "Ký mở khóa QC thất bại.");
    } catch (err) {
        if (err?.response?.status === 401 || err?.response?.status === 403) {
            throw new Error(
                err?.response?.data?.message ||
                err?.response?.data?.title ||
                "Chỉ Quản lý Lab (Manager) được ký duyệt khắc phục và mở khóa máy sau vi phạm Westgard."
            );
        }
        throw extractQcError(err, `Không ký được mở khóa QC cho lần chạy ${runId}.`);
    }
}

/**
 * Fetch QC dashboard summary metrics.
 */
export async function fetchQcDashboardSummary() {
    const api = await getApi();
    try {
        const res = await api.get("/qc/summary");
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || "Không thể tải tổng quan chất lượng IQC.");
    } catch (err) {
        throw extractQcError(err, "Không thể tải tổng quan chất lượng IQC.");
    }
}

/**
 * Fetch active QC flags & violations.
 */
export async function fetchQcFlags() {
    const api = await getApi();
    try {
        const res = await api.get("/qc/flags");
        if (res.data?.success && res.data?.data) {
            return res.data.data;
        }
        throw new Error(res.data?.message || "Không thể tải danh sách cảnh báo QC.");
    } catch (err) {
        if (err?.response?.status === 404) {
            try {
                const res = await api.get("/QcFlags");
                if (res.data?.success && res.data?.data) {
                    return res.data.data;
                }
            } catch (err2) {
                throw extractQcError(err2, "Không thể tải danh sách cảnh báo QC.");
            }
        }
        throw extractQcError(err, "Không thể tải danh sách cảnh báo QC.");
    }
}
