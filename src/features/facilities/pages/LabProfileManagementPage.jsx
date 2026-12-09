/**
 * @file LabProfileManagementPage.jsx
 * @description Quản lý Hồ Sơ Chuyên Môn Nhân Viên Lab (trình độ, chứng chỉ, phòng xét nghiệm phụ trách).
 *
 * Phân quyền nghiệp vụ:
 * - Admin: Toàn quyền Xem, Tạo mới, Cập nhật và Lưu trữ (xóa mềm) hồ sơ chuyên môn gắn với tài khoản Lab.
 * - Manager: Chỉ xem danh mục và chi tiết hồ sơ để điều phối nhân sự và năng lực phòng xét nghiệm.
 *
 * Ràng buộc kỹ thuật & an toàn dữ liệu:
 * - Tách biệt hồ sơ chuyên môn (`lab_user_profiles`) khỏi tài khoản đăng nhập (`accounts`).
 * - Mọi thao tác Tạo / Sửa / Lưu trữ đều bắt buộc nhập lý do (`5–500` ký tự) để lưu Audit Trail.
 * - Sử dụng Optimistic Concurrency (`expectedRevision`) chống ghi đè khi nhiều người thao tác đồng thời.
 * - Backend tự động chặn xóa nếu nhân viên còn lịch ca trực trong ngày hiện tại hoặc tương lai.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Row, Col, Table, Button, Form, Modal, Spinner, Badge, Alert } from 'react-bootstrap';
import { Plus, Search, X as LucideX, RefreshCw, SquarePen, Trash2, Eye, Building2, Award, UserCheck } from 'lucide-react';
import TablePagination from '../../../components/ui/TablePagination';
import { useAuth } from '../../../shared/contexts/AuthContext';
import { useNotificationContext } from '../../../shared/contexts/NotificationContext';
import { ROLES, resolveRoleId } from '../../../constants/roles';
import { labProfileApi, extractLabProfileError } from '../api/labProfileApi';

const PAGE_SIZE = 10;

/**
 * Formats an ISO timestamp into Vietnamese `DD/MM/YYYY HH:mm` display format.
 *
 * @param {string | null | undefined} isoValue - ISO date string from API.
 * @returns {string} Formatted date string or `-`.
 */
function formatDateTime(isoValue) {
    if (!isoValue) return '—';
    const d = new Date(isoValue);
    if (Number.isNaN(d.getTime())) return '—';
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Validates Lab profile form fields against Backend DTO constraints before submission.
 *
 * @param {{ accountId?: string, fullName: string, qualification: string, assignedRoom: string, reason: string }} data
 * @param {boolean} isCreate - Whether validating a Create request (requires `accountId`).
 * @returns {string | null} First validation error message, or `null` if valid.
 */
function validateProfileForm(data, isCreate) {
    if (isCreate && !data.accountId?.trim()) {
        return 'Vui lòng chọn tài khoản nhân viên Lab hợp lệ.';
    }
    const name = (data.fullName || '').trim();
    if (name.length < 2 || name.length > 200) {
        return 'Họ và tên là bắt buộc (từ 2 đến 200 ký tự).';
    }
    const qual = (data.qualification || '').trim();
    if (!qual || qual.length > 500) {
        return 'Trình độ / Chứng chỉ chuyên môn là bắt buộc (tối đa 500 ký tự).';
    }
    if (!data.assignedRoom?.trim()) {
        return 'Vui lòng chọn phòng xét nghiệm phụ trách.';
    }
    const reason = (data.reason || '').trim();
    if (reason.length < 5 || reason.length > 500) {
        return 'Lý do thay đổi là bắt buộc (từ 5 đến 500 ký tự) để lưu lịch sử kiểm toán.';
    }
    return null;
}

const LabProfileManagementPage = () => {
    const { user, userRoleId, userRole } = useAuth();
    const { showSuccess, showError } = useNotificationContext();

    const resolvedRole = resolveRoleId(userRoleId ?? userRole ?? user?.role);
    const isAdmin = resolvedRole === ROLES.ADMIN;

    // Directory & filter states
    const [profiles, setProfiles] = useState([]);
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [currentPage, setCurrentPage] = useState(1);
    const [rooms, setRooms] = useState([]);
    const [loading, setLoading] = useState(false);

    const [searchInput, setSearchInput] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [roomFilter, setRoomFilter] = useState('ALL');
    const [createdFrom, setCreatedFrom] = useState('');
    const [createdTo, setCreatedTo] = useState('');

    // Detail modal state
    const [viewingProfile, setViewingProfile] = useState(null);

    // Create / Edit modal state (Admin only)
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingProfile, setEditingProfile] = useState(null);
    const [eligibleAccounts, setEligibleAccounts] = useState([]);
    const [loadingAccounts, setLoadingAccounts] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState('');
    const [formData, setFormData] = useState({
        accountId: '',
        fullName: '',
        qualification: '',
        assignedRoom: '',
        reason: ''
    });

    // Archive / Soft-delete modal state (Admin only)
    const [deletingProfile, setDeletingProfile] = useState(null);
    const [deleteReason, setDeleteReason] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [deleting, setDeleting] = useState(false);

    // Debounce search input (300ms per AGENTS-DESIGN.md)
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchInput.trim());
            setCurrentPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const fetchRooms = useCallback(async () => {
        try {
            const list = await labProfileApi.getRooms();
            setRooms(list);
        } catch (err) {
            console.warn('Không thể tải danh sách phòng Lab:', err);
        }
    }, []);

    const fetchProfiles = useCallback(async () => {
        if (createdFrom && createdTo && createdFrom > createdTo) {
            showError('Ngày bắt đầu không được lớn hơn ngày kết thúc.');
            return;
        }
        setLoading(true);
        try {
            const res = await labProfileApi.list({
                search: debouncedSearch,
                roomId: roomFilter,
                createdFrom: createdFrom || undefined,
                createdTo: createdTo || undefined,
                page: currentPage,
                pageSize: PAGE_SIZE
            });
            setProfiles(res.items);
            setTotalItems(res.total);
            setTotalPages(Math.max(1, res.totalPages));
        } catch (err) {
            showError(extractLabProfileError(err, 'Không thể tải danh sách hồ sơ chuyên môn Lab.'));
        } finally {
            setLoading(false);
        }
    }, [debouncedSearch, roomFilter, createdFrom, createdTo, currentPage, showError]);

    useEffect(() => {
        fetchRooms();
    }, [fetchRooms]);

    useEffect(() => {
        fetchProfiles();
    }, [fetchProfiles]);

    const handleResetFilters = () => {
        setSearchInput('');
        setDebouncedSearch('');
        setRoomFilter('ALL');
        setCreatedFrom('');
        setCreatedTo('');
        setCurrentPage(1);
    };

    const hasActiveFilter = searchInput !== '' || roomFilter !== 'ALL' || createdFrom !== '' || createdTo !== '';

    const handleOpenCreateModal = async () => {
        setEditingProfile(null);
        setFormError('');
        setFormData({
            accountId: '',
            fullName: '',
            qualification: '',
            assignedRoom: rooms[0]?.id || '',
            reason: ''
        });
        setShowFormModal(true);
        setLoadingAccounts(true);
        try {
            const res = await labProfileApi.getEligibleAccounts({ page: 1, pageSize: 100 });
            setEligibleAccounts(res.items);
        } catch (err) {
            setFormError(extractLabProfileError(err, 'Không thể tải danh sách tài khoản nhân viên Lab.'));
        } finally {
            setLoadingAccounts(false);
        }
    };

    const handleOpenEditModal = (profile) => {
        setEditingProfile(profile);
        setFormError('');
        setFormData({
            accountId: profile.id,
            fullName: profile.fullName || '',
            qualification: profile.qualification || '',
            assignedRoom: profile.assignedRoom || '',
            reason: ''
        });
        setShowFormModal(true);
    };

    const handleSelectAccount = (accountId) => {
        const picked = eligibleAccounts.find((a) => a.id === accountId);
        setFormData((prev) => ({
            ...prev,
            accountId,
            fullName: picked?.fullName || prev.fullName
        }));
    };

    const handleSubmitForm = async (e) => {
        e.preventDefault();
        const isCreate = !editingProfile;
        const validationMsg = validateProfileForm(formData, isCreate);
        if (validationMsg) {
            setFormError(validationMsg);
            return;
        }

        setSubmitting(true);
        setFormError('');
        try {
            if (isCreate) {
                await labProfileApi.create({
                    accountId: formData.accountId.trim(),
                    fullName: formData.fullName.trim(),
                    qualification: formData.qualification.trim(),
                    assignedRoom: formData.assignedRoom.trim(),
                    reason: formData.reason.trim()
                });
                showSuccess('Đã tạo hồ sơ chuyên môn Lab thành công.');
            } else {
                await labProfileApi.update(editingProfile.id, {
                    fullName: formData.fullName.trim(),
                    qualification: formData.qualification.trim(),
                    assignedRoom: formData.assignedRoom.trim(),
                    reason: formData.reason.trim(),
                    expectedRevision: editingProfile.revision
                });
                showSuccess('Đã cập nhật hồ sơ chuyên môn Lab thành công.');
            }
            setShowFormModal(false);
            fetchProfiles();
        } catch (err) {
            if (err?.response?.status === 409) {
                fetchProfiles();
            }
            setFormError(extractLabProfileError(err, isCreate ? 'Không thể tạo hồ sơ Lab.' : 'Không thể cập nhật hồ sơ Lab.'));
        } finally {
            setSubmitting(false);
        }
    };

    const handleOpenDeleteModal = (profile) => {
        setDeletingProfile(profile);
        setDeleteReason('');
        setDeleteError('');
    };

    const handleConfirmDelete = async (e) => {
        e.preventDefault();
        const reason = deleteReason.trim();
        if (reason.length < 5 || reason.length > 500) {
            setDeleteError('Vui lòng nhập lý do lưu trữ hồ sơ (từ 5 đến 500 ký tự).');
            return;
        }
        setDeleting(true);
        setDeleteError('');
        try {
            await labProfileApi.remove(deletingProfile.id, {
                expectedRevision: deletingProfile.revision,
                reason
            });
            showSuccess(`Đã lưu trữ hồ sơ chuyên môn của ${deletingProfile.fullName}.`);
            setDeletingProfile(null);
            fetchProfiles();
        } catch (err) {
            setDeleteError(extractLabProfileError(err, 'Không thể lưu trữ hồ sơ Lab.'));
        } finally {
            setDeleting(false);
        }
    };

    const availableAccounts = eligibleAccounts.filter((a) => !a.hasProfile);
    const takenAccounts = eligibleAccounts.filter((a) => a.hasProfile);

    return (
        <div className="w-100 py-1">
            {/* Page Header Card */}
            <div className="bms-page-header-card mb-4">
                <div className="bms-page-header-content flex-column align-items-start">
                    <div className="bms-page-title-row">
                        <h1 className="bms-page-title">Hồ Sơ Chuyên Môn Nhân Viên Lab</h1>
                        {!isAdmin && (
                            <Badge bg="light" text="secondary" className="border ms-2 fw-normal">
                                Chế độ chỉ xem
                            </Badge>
                        )}
                    </div>
                    <p className="text-muted small m-0 mt-1">
                        Quản lý trình độ chuyên môn, chứng chỉ và phòng xét nghiệm phụ trách của kỹ thuật viên và trưởng Lab
                    </p>
                </div>
                <div className="bms-page-actions">
                    <Button
                        variant="outline-secondary"
                        size="sm"
                        className="rounded-pill px-3 py-2 fw-semibold d-flex align-items-center gap-2"
                        onClick={fetchProfiles}
                        disabled={loading}
                    >
                        <RefreshCw className={loading ? 'fa-spin' : ''} size={13} />
                        <span>Làm mới</span>
                    </Button>
                    {isAdmin && (
                        <Button
                            variant="primary"
                            size="sm"
                            className="rounded-pill px-3 py-2 fw-semibold d-flex align-items-center gap-2"
                            style={{ backgroundColor: '#1E60E6', borderColor: '#1E60E6' }}
                            onClick={handleOpenCreateModal}
                        >
                            <Plus size={14} />
                            <span>Tạo hồ sơ mới</span>
                        </Button>
                    )}
                </div>
            </div>

            {/* Filter Bar */}
            <div className="bms-filter-bar mb-3">
                <div className="bms-search-input-pill" style={{ minWidth: '280px' }}>
                    <Search className="bms-search-icon" size="1em" />
                    <input
                        type="text"
                        maxLength={100}
                        placeholder="Tìm theo họ tên nhân viên hoặc chuyên môn..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                    />
                    {searchInput && (
                        <button
                            type="button"
                            className="bms-search-clear"
                            onClick={() => setSearchInput('')}
                            title="Xóa tìm kiếm"
                        >
                            <LucideX size={12} />
                        </button>
                    )}
                </div>

                <Form.Select
                    value={roomFilter}
                    onChange={(e) => {
                        setRoomFilter(e.target.value);
                        setCurrentPage(1);
                    }}
                    style={{ width: 'auto', minWidth: '200px' }}
                    aria-label="Lọc theo phòng Lab"
                >
                    <option value="ALL">Tất cả phòng xét nghiệm</option>
                    {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                            {r.code ? `${r.code} – ${r.name}` : r.name}
                        </option>
                    ))}
                </Form.Select>

                <div className="d-flex align-items-center gap-2">
                    <span className="text-muted small text-nowrap">Từ:</span>
                    <Form.Control
                        type="date"
                        size="sm"
                        min="2000-01-01"
                        max="2100-12-31"
                        value={createdFrom}
                        onChange={(e) => {
                            setCreatedFrom(e.target.value);
                            setCurrentPage(1);
                        }}
                        style={{ width: 'auto' }}
                    />
                    <span className="text-muted small text-nowrap">Đến:</span>
                    <Form.Control
                        type="date"
                        size="sm"
                        min="2000-01-01"
                        max="2100-12-31"
                        value={createdTo}
                        onChange={(e) => {
                            setCreatedTo(e.target.value);
                            setCurrentPage(1);
                        }}
                        style={{ width: 'auto' }}
                    />
                </div>

                {hasActiveFilter && (
                    <Button
                        variant="outline-secondary"
                        size="sm"
                        className="rounded-pill px-3 text-nowrap"
                        onClick={handleResetFilters}
                    >
                        Đặt lại
                    </Button>
                )}

                <span className="bms-filter-meta">
                    Tổng: <strong>{totalItems}</strong> hồ sơ
                </span>
            </div>

            {/* Table Card */}
            <div className="bms-table-standalone-section">
                <div className="bms-table-standalone-body">
                    {loading ? (
                        <div className="text-center py-5">
                            <Spinner animation="border" variant="primary" />
                            <div className="text-muted small mt-2">Đang tải danh sách hồ sơ chuyên môn Lab...</div>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <Table hover className="align-middle mb-0">
                                <thead>
                                    <tr>
                                        <th className="ps-4">Họ Tên Nhân Viên</th>
                                        <th>Trình Độ &amp; Chuyên Môn</th>
                                        <th>Phòng Lab Phụ Trách</th>
                                        <th className="text-center">Phiên Bản</th>
                                        <th>Cập Nhật Lần Cuối</th>
                                        <th className="text-center pe-4">Thao Tác</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {profiles.length > 0 ? (
                                        profiles.map((item) => (
                                            <tr key={item.id}>
                                                <td className="ps-4">
                                                    <div className="fw-bold text-primary">{item.fullName}</div>
                                                    <div className="text-muted" style={{ fontSize: '12px' }}>
                                                        Mã tài khoản: <code>{item.id}</code>
                                                    </div>
                                                </td>
                                                <td style={{ maxWidth: '340px' }}>
                                                    <span className="text-dark">{item.qualification}</span>
                                                </td>
                                                <td>
                                                    <Badge bg="info" text="dark" className="bg-opacity-10 border border-info-subtle fw-semibold px-2 py-1">
                                                        {item.roomName || item.assignedRoom}
                                                    </Badge>
                                                </td>
                                                <td className="text-center">
                                                    <Badge bg="light" text="dark" className="border">
                                                        v{item.revision}
                                                    </Badge>
                                                </td>
                                                <td className="text-muted small">
                                                    {formatDateTime(item.updatedAt || item.createdAt)}
                                                </td>
                                                <td className="text-center pe-4">
                                                    <div className="d-inline-flex align-items-center justify-content-center gap-1">
                                                        <Button
                                                            variant="light"
                                                            size="sm"
                                                            className="rounded-pill px-2 py-1 border text-primary"
                                                            title="Xem chi tiết hồ sơ"
                                                            onClick={() => setViewingProfile(item)}
                                                        >
                                                            <Eye size={14} />
                                                        </Button>
                                                        {isAdmin && (
                                                            <>
                                                                <Button
                                                                    variant="light"
                                                                    size="sm"
                                                                    className="rounded-pill px-2 py-1 border text-warning"
                                                                    title="Cập nhật hồ sơ"
                                                                    onClick={() => handleOpenEditModal(item)}
                                                                >
                                                                    <SquarePen size={14} />
                                                                </Button>
                                                                <Button
                                                                    variant="light"
                                                                    size="sm"
                                                                    className="rounded-pill px-2 py-1 border text-danger"
                                                                    title="Lưu trữ (xóa mềm) hồ sơ"
                                                                    onClick={() => handleOpenDeleteModal(item)}
                                                                >
                                                                    <Trash2 size={14} />
                                                                </Button>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))
                                    ) : (
                                        <tr>
                                            <td colSpan={6} className="text-center py-5 text-muted">
                                                <div className="fw-semibold mb-1">Chưa có hồ sơ chuyên môn Lab nào phù hợp</div>
                                                <div className="small">
                                                    {hasActiveFilter
                                                        ? 'Thử điều chỉnh bộ lọc tìm kiếm hoặc chọn lại phòng xét nghiệm.'
                                                        : isAdmin
                                                            ? 'Nhấn "Tạo hồ sơ mới" để gắn trình độ chuyên môn và phòng phụ trách cho nhân viên Lab.'
                                                            : 'Liên hệ Quản trị viên để thiết lập hồ sơ chuyên môn cho nhân viên Lab.'}
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </Table>
                        </div>
                    )}
                </div>

                {totalPages > 1 && (
                    <div className="px-4 py-3 border-top">
                        <TablePagination
                            currentPage={currentPage}
                            totalPages={totalPages}
                            totalItems={totalItems}
                            pageSize={PAGE_SIZE}
                            onPageChange={setCurrentPage}
                        />
                    </div>
                )}
            </div>

            {/* Modal 1: View Detail (Admin & Manager) */}
            <Modal show={!!viewingProfile} onHide={() => setViewingProfile(null)} centered size="lg">
                <Modal.Header closeButton className="border-bottom px-4 py-3">
                    <Modal.Title className="fs-5 fw-bold text-primary d-flex align-items-center gap-2">
                        <UserCheck size={18} />
                        <span>Chi Tiết Hồ Sơ Chuyên Môn Lab</span>
                    </Modal.Title>
                </Modal.Header>
                <Modal.Body className="px-4 py-3">
                    {viewingProfile && (
                        <Row className="g-3">
                            <Col md={6}>
                                <div className="p-3 rounded-3 bg-light border">
                                    <div className="text-muted small mb-1">Họ tên nhân viên</div>
                                    <div className="fw-bold text-dark fs-6">{viewingProfile.fullName}</div>
                                </div>
                            </Col>
                            <Col md={6}>
                                <div className="p-3 rounded-3 bg-light border">
                                    <div className="text-muted small mb-1">Mã tài khoản liên kết</div>
                                    <div className="fw-semibold font-monospace">{viewingProfile.id}</div>
                                </div>
                            </Col>
                            <Col md={12}>
                                <div className="p-3 rounded-3 bg-light border">
                                    <div className="text-muted small mb-1 d-flex align-items-center gap-1">
                                        <Award size={14} /> Trình độ &amp; Chứng chỉ chuyên môn
                                    </div>
                                    <div className="text-dark">{viewingProfile.qualification}</div>
                                </div>
                            </Col>
                            <Col md={6}>
                                <div className="p-3 rounded-3 bg-light border">
                                    <div className="text-muted small mb-1 d-flex align-items-center gap-1">
                                        <Building2 size={14} /> Phòng xét nghiệm phụ trách
                                    </div>
                                    <div className="fw-semibold text-primary">
                                        {viewingProfile.roomName || viewingProfile.assignedRoom}
                                    </div>
                                </div>
                            </Col>
                            <Col md={6}>
                                <div className="p-3 rounded-3 bg-light border">
                                    <div className="text-muted small mb-1">Phiên bản kiểm soát</div>
                                    <div className="fw-semibold">Phiên bản v{viewingProfile.revision}</div>
                                </div>
                            </Col>
                            <Col md={6}>
                                <div className="small text-muted">Ngày tạo: <strong>{formatDateTime(viewingProfile.createdAt)}</strong></div>
                            </Col>
                            <Col md={6}>
                                <div className="small text-muted">Cập nhật gần nhất: <strong>{formatDateTime(viewingProfile.updatedAt)}</strong></div>
                            </Col>
                        </Row>
                    )}
                </Modal.Body>
                <Modal.Footer className="border-top px-4 py-3">
                    {isAdmin && viewingProfile && (
                        <Button
                            variant="outline-primary"
                            size="sm"
                            className="rounded-pill px-3"
                            onClick={() => {
                                const target = viewingProfile;
                                setViewingProfile(null);
                                handleOpenEditModal(target);
                            }}
                        >
                            Chỉnh sửa hồ sơ
                        </Button>
                    )}
                    <Button variant="secondary" size="sm" className="rounded-pill px-4" onClick={() => setViewingProfile(null)}>
                        Đóng
                    </Button>
                </Modal.Footer>
            </Modal>

            {/* Modal 2: Create / Update Profile (Admin only) */}
            <Modal show={showFormModal} onHide={() => !submitting && setShowFormModal(false)} centered size="lg" backdrop="static">
                <Form onSubmit={handleSubmitForm}>
                    <Modal.Header closeButton={!submitting} className="border-bottom px-4 py-3">
                        <Modal.Title className="fs-5 fw-bold text-primary">
                            {editingProfile ? 'Cập Nhật Hồ Sơ Chuyên Môn Lab' : 'Tạo Hồ Sơ Chuyên Môn Lab Mới'}
                        </Modal.Title>
                    </Modal.Header>
                    <Modal.Body className="px-4 py-3">
                        {formError && (
                            <Alert variant="danger" className="py-2 small mb-3">
                                {formError}
                            </Alert>
                        )}

                        {!editingProfile ? (
                            <Form.Group className="mb-3">
                                <Form.Label className="fw-semibold small">
                                    Tài khoản nhân viên Lab liên kết <span className="text-danger">*</span>
                                </Form.Label>
                                {loadingAccounts ? (
                                    <div className="d-flex align-items-center gap-2 text-muted small py-2">
                                        <Spinner size="sm" animation="border" />
                                        <span>Đang tải danh sách tài khoản Lab...</span>
                                    </div>
                                ) : (
                                    <>
                                        {availableAccounts.length === 0 && (
                                            <Alert variant="info" className="py-2 small mb-2">
                                                Tất cả tài khoản nhân viên Lab đang hoạt động đều đã có hồ sơ chuyên môn.
                                            </Alert>
                                        )}
                                        <Form.Select
                                            value={formData.accountId}
                                            onChange={(e) => handleSelectAccount(e.target.value)}
                                            disabled={availableAccounts.length === 0}
                                            required
                                        >
                                        <option value="">-- Chọn tài khoản kỹ thuật viên / trưởng Lab chưa có hồ sơ --</option>
                                        {availableAccounts.map((acc) => (
                                            <option key={acc.id} value={acc.id}>
                                                {acc.fullName} (@{acc.username})
                                            </option>
                                        ))}
                                        {takenAccounts.length > 0 && (
                                            <optgroup label="Đã có hồ sơ (không thể tạo trùng)">
                                                {takenAccounts.map((acc) => (
                                                    <option key={acc.id} value={acc.id} disabled>
                                                        {acc.fullName} (@{acc.username}) — Đã có hồ sơ
                                                    </option>
                                                ))}
                                            </optgroup>
                                        )}
                                        </Form.Select>
                                    </>
                                )}
                                <Form.Text className="text-muted">
                                    Hồ sơ chỉ lưu thông tin chuyên môn, không thay đổi mật khẩu hay phân quyền đăng nhập của tài khoản.
                                </Form.Text>
                            </Form.Group>
                        ) : (
                            <div className="p-2 px-3 rounded-3 bg-light border mb-3 small text-muted">
                                Tài khoản liên kết (không thể đổi): <strong className="text-dark font-monospace">{editingProfile.id}</strong> · Phiên bản hiện tại: <strong>v{editingProfile.revision}</strong>
                            </div>
                        )}

                        <Row className="g-3">
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">
                                        Họ và tên <span className="text-danger">*</span>
                                    </Form.Label>
                                    <Form.Control
                                        type="text"
                                        maxLength={200}
                                        placeholder="VD: KTV. Trần Minh Tuấn"
                                        value={formData.fullName}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, fullName: e.target.value }))}
                                        required
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">
                                        Phòng xét nghiệm phụ trách <span className="text-danger">*</span>
                                    </Form.Label>
                                    <Form.Select
                                        value={formData.assignedRoom}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, assignedRoom: e.target.value }))}
                                        required
                                    >
                                        <option value="">-- Chọn phòng Lab đang hoạt động --</option>
                                        {rooms.map((r) => (
                                            <option key={r.id} value={r.id}>
                                                {r.code ? `${r.code} – ${r.name}` : r.name}
                                            </option>
                                        ))}
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                            <Col md={12}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">
                                        Trình độ &amp; Chứng chỉ chuyên môn <span className="text-danger">*</span>
                                    </Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={2}
                                        maxLength={500}
                                        placeholder="VD: Cử nhân Kỹ thuật Xét nghiệm Y học – Chứng chỉ vận hành máy Huyết học & Sinh hóa"
                                        value={formData.qualification}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, qualification: e.target.value }))}
                                        required
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={12}>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">
                                        Lý do {editingProfile ? 'cập nhật' : 'tạo hồ sơ'} <span className="text-danger">*</span>
                                    </Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={2}
                                        minLength={5}
                                        maxLength={500}
                                        placeholder="Nhập lý do tối thiểu 5 ký tự để ghi nhận lịch sử kiểm toán..."
                                        value={formData.reason}
                                        onChange={(e) => setFormData((prev) => ({ ...prev, reason: e.target.value }))}
                                        required
                                    />
                                    <Form.Text className="text-muted">
                                        {formData.reason.trim().length}/500 ký tự (bắt buộc từ 5 đến 500 ký tự).
                                    </Form.Text>
                                </Form.Group>
                            </Col>
                        </Row>
                    </Modal.Body>
                    <Modal.Footer className="border-top px-4 py-3">
                        <Button
                            variant="outline-secondary"
                            size="sm"
                            className="rounded-pill px-3"
                            onClick={() => setShowFormModal(false)}
                            disabled={submitting}
                        >
                            Hủy
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            className="rounded-pill px-4 fw-semibold"
                            style={{ backgroundColor: '#1E60E6', borderColor: '#1E60E6' }}
                            disabled={submitting || (!editingProfile && (loadingAccounts || availableAccounts.length === 0))}
                        >
                            {submitting ? (
                                <>
                                    <Spinner size="sm" animation="border" className="me-2" />
                                    Đang lưu...
                                </>
                            ) : editingProfile ? 'Lưu thay đổi' : 'Tạo hồ sơ'}
                        </Button>
                    </Modal.Footer>
                </Form>
            </Modal>

            {/* Modal 3: Archive / Soft-delete Profile (Admin only) */}
            <Modal show={!!deletingProfile} onHide={() => !deleting && setDeletingProfile(null)} centered backdrop="static">
                <Form onSubmit={handleConfirmDelete}>
                    <Modal.Header closeButton={!deleting} className="border-bottom px-4 py-3">
                        <Modal.Title className="fs-5 fw-bold text-danger">Lưu Trữ Hồ Sơ Chuyên Môn Lab</Modal.Title>
                    </Modal.Header>
                    <Modal.Body className="px-4 py-3">
                        {deleteError && (
                            <Alert variant="danger" className="py-2 small mb-3">
                                {deleteError}
                            </Alert>
                        )}
                        {deletingProfile && (
                            <>
                                <p className="small text-dark mb-2">
                                    Bạn đang yêu cầu lưu trữ (xóa mềm) hồ sơ chuyên môn của{' '}
                                    <strong>{deletingProfile.fullName}</strong> (phòng{' '}
                                    <strong>{deletingProfile.roomName || deletingProfile.assignedRoom}</strong>).
                                </p>
                                <Alert variant="warning" className="py-2 small mb-3">
                                    Thao tác này giữ nguyên tài khoản đăng nhập và lịch sử trước đây. Hệ thống sẽ tự động chặn nếu nhân viên vẫn còn phân công ca trực trong hôm nay hoặc tương lai.
                                </Alert>
                                <Form.Group>
                                    <Form.Label className="fw-semibold small">
                                        Lý do lưu trữ hồ sơ <span className="text-danger">*</span>
                                    </Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={2}
                                        minLength={5}
                                        maxLength={500}
                                        placeholder="VD: Nhân viên chuyển bộ phận công tác theo quyết định số..."
                                        value={deleteReason}
                                        onChange={(e) => setDeleteReason(e.target.value)}
                                        required
                                    />
                                    <Form.Text className="text-muted">
                                        {deleteReason.trim().length}/500 ký tự (bắt buộc từ 5 đến 500 ký tự).
                                    </Form.Text>
                                </Form.Group>
                            </>
                        )}
                    </Modal.Body>
                    <Modal.Footer className="border-top px-4 py-3">
                        <Button
                            variant="outline-secondary"
                            size="sm"
                            className="rounded-pill px-3"
                            onClick={() => setDeletingProfile(null)}
                            disabled={deleting}
                        >
                            Hủy
                        </Button>
                        <Button
                            type="submit"
                            variant="danger"
                            size="sm"
                            className="rounded-pill px-4 fw-semibold"
                            disabled={deleting}
                        >
                            {deleting ? (
                                <>
                                    <Spinner size="sm" animation="border" className="me-2" />
                                    Đang xử lý...
                                </>
                            ) : 'Xác nhận lưu trữ'}
                        </Button>
                    </Modal.Footer>
                </Form>
            </Modal>
        </div>
    );
};

export default LabProfileManagementPage;
