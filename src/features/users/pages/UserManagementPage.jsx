/**
 * @file UserManagementPage.jsx
 * @description Master Employee & User Accounts Management Page (UC14 - Lâm Gia Bảo).
 * Supports: View, Create, Update, Delete Employee Accounts, Lock/Unlock, Role Filtering & Search.
 * Enforces BR-IAM-01 (Employee Codes & Password Policy) and BR-IAM-02 (RBAC Controls).
 * Separation of Duties: Admin controls identity, roles, and status; clinical diagnoses and test results remain strictly with medical clinicians.
 * Conforms to: Production Medical Standards, ISO 15189, RBAC Architecture & OWASP Top 10.
 * @module features/users/pages/UserManagementPage
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Container, Row, Col, Card, Button, Table, Modal, Form,
  Alert, Badge, Spinner, InputGroup
} from 'react-bootstrap';
import { UserCog, Key, Lock as LucideLock, Unlock as LucideUnlock, Trash2, Plus, Save as LucideSave, User as LucideUser, Search as LucideSearch, Filter, ShieldCheck, X as LucideX } from 'lucide-react';
import UnifiedUserInfoModal from '../components/UnifiedUserInfoModal';
import TablePagination, { usePagination } from '../../../components/ui/TablePagination';
import { userManagementService } from '../../../services/userManagementService';
import { ROLES, ROLE_LABELS, ALL_ROLES, resolveRoleId, getStoredUser } from '../../../constants/roles';

const VIETNAMESE_ROLES = Object.freeze({
  [ROLES.ADMIN]: 'Quản Trị Viên Hệ Thống',
  [ROLES.MANAGER]: 'Quản Lý Phòng Xét Nghiệm',
  [ROLES.LAB]: 'Kỹ Thuật Viên Xét Nghiệm',
  [ROLES.DOCTOR]: 'Bác Sĩ Lâm Sàng',
  [ROLES.RECEPTIONIST]: 'Lễ Tân Tiếp Đón',
  [ROLES.PATIENT]: 'Bệnh Nhân',
});

const ROLE_BADGE_BG = Object.freeze({
  [ROLES.ADMIN]: 'danger',
  [ROLES.MANAGER]: 'primary',
  [ROLES.LAB]: 'info',
  [ROLES.DOCTOR]: 'success',
  [ROLES.RECEPTIONIST]: 'warning',
  [ROLES.PATIENT]: 'secondary',
});

/** Count Doctor + Lab from stats.byRole (any key casing) or fall back to user list. */
function countClinicalStaff(byRole, users) {
  const br = byRole || {};
  const pick = (...keys) => keys.reduce((n, k) => n + Number(br[k] || 0), 0);
  const fromStats = pick('doctor', 'Doctor', '2', 2) + pick('lab', 'Lab', 'LabTechnician', 'lab_user', '3', 3);
  if (fromStats > 0) return fromStats;
  return (Array.isArray(users) ? users : []).filter((u) => {
    const id = resolveRoleId(u);
    return id === ROLES.DOCTOR || id === ROLES.LAB;
  }).length;
}

/**
 * Unified administrative user and employee account management view.
 *
 * @returns {JSX.Element} Rendered user management dashboard.
 */
export default function UserManagementPage() {
  const currentActor = useMemo(() => getStoredUser(), []);
  const currentActorId = String(currentActor?.id || currentActor?.userId || currentActor?._id || '').trim();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRole, setSelectedRole] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');

  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, byRole: {} });

  const [selectedUser, setSelectedUser] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileData, setProfileData] = useState(null);
  const [labRooms, setLabRooms] = useState([]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    roleId: ROLES.DOCTOR,
    password: '',
    confirmPassword: '',
    isActive: true,
  });
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');

  const [userToDelete, setUserToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [userToToggle, setUserToToggle] = useState(null);
  const [toggleLoading, setToggleLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const usersRes = await userManagementService.getAllUsers();
      if (usersRes?.success) {
        let rawList = usersRes.data;
        if (!Array.isArray(rawList)) {
          rawList = Array.isArray(rawList?.items)
            ? rawList.items
            : (Array.isArray(rawList?.data) ? rawList.data : []);
        }
        setUsers(rawList);
      } else {
        setError(usersRes?.message || 'Không thể tải danh sách tài khoản. Vui lòng thử lại.');
      }

      try {
        const statsRes = await userManagementService.getUserStats();
        if (statsRes?.success && statsRes.data) {
          setStats(statsRes.data);
        }
      } catch (e) {
        console.warn('[UserManagementPage] Failed to load stats:', e);
      }

      try {
        const roomsFn = userManagementService.getLabRooms || userManagementService.getAllLabRooms;
        if (typeof roomsFn === 'function') {
          const rooms = await roomsFn();
          setLabRooms(Array.isArray(rooms) ? rooms : []);
        }
      } catch (e) {
        console.warn('[UserManagementPage] Failed to load lab rooms:', e);
      }
    } catch (err) {
      console.error('[UserManagementPage] Error loading data:', err);
      setError('Không thể kết nối đến máy chủ quản lý tài khoản.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const safeUsers = useMemo(() => (Array.isArray(users) ? users : []), [users]);

  const filteredUsers = useMemo(() => {
    return safeUsers.filter(user => {
      const matchSearch =
        !searchTerm.trim() ||
        user.fullName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.username?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.phone?.includes(searchTerm);

      const matchRole =
        selectedRole === 'all' ||
        user.role === selectedRole ||
        String(user.roleId) === String(selectedRole);

      const matchStatus =
        selectedStatus === 'all' ||
        (selectedStatus === 'active' && user.isActive) ||
        (selectedStatus === 'inactive' && !user.isActive);

      return matchSearch && matchRole && matchStatus;
    });
  }, [safeUsers, searchTerm, selectedRole, selectedStatus]);

  const usersPag = usePagination(filteredUsers, 10);

  const handleOpenUserDetail = async (user) => {
    if ((resolveRoleId(user.roleId) ?? resolveRoleId(user.role)) === ROLES.PATIENT) {
      return;
    }
    setSelectedUser(user);
    setShowDetailModal(true);
    setProfileLoading(true);
    try {
      const detailed = await userManagementService.getUserById(user.id);
      if (detailed) {
        setSelectedUser(detailed);
        setProfileData(detailed.doctorProfile || detailed.labProfile || detailed.patientProfile || detailed);
      }
    } catch {
      setProfileData(user.doctorProfile || user.labProfile || user.patientProfile || null);
    } finally {
      setProfileLoading(false);
    }
  };

  const handleSaveAccount = async (updatedData) => {
    const res = await userManagementService.updateUser(updatedData.id, updatedData);
    if (res.success) {
      setSuccess('Cập nhật hồ sơ tài khoản & thông tin chuyên môn y tế thành công.');
      if (res.data?.data) {
        setSelectedUser((prev) => ({ ...prev, ...updatedData }));
      }
      loadData();
    } else {
      throw new Error(res.message || 'Cập nhật thất bại.');
    }
  };

  const handleSavePassword = async (newPassword) => {
    if (!selectedUser) return;
    const res = await userManagementService.changePassword(selectedUser.id, newPassword, selectedUser);
    if (res.success) {
      setSuccess(`Đã cấp lại mật khẩu thành công cho nhân sự ${selectedUser.fullName}.`);
    } else {
      throw new Error(res.message || 'Cấp lại mật khẩu thất bại.');
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreateError('');

    if (!createForm.fullName.trim()) {
      setCreateError('Vui lòng nhập họ và tên nhân viên.');
      return;
    }
    if (!createForm.email.trim() || !createForm.email.includes('@')) {
      setCreateError('Địa chỉ email làm việc không hợp lệ.');
      return;
    }
    if (!createForm.password || createForm.password.length < 8) {
      setCreateError('Mật khẩu phải có độ dài tối thiểu 8 ký tự.');
      return;
    }
    const hasUpper = /[A-Z]/.test(createForm.password);
    const hasLower = /[a-z]/.test(createForm.password);
    const hasNumber = /[0-9]/.test(createForm.password);
    const hasSpecial = /[!@#$%^&*]/.test(createForm.password);
    if (!hasUpper || !hasLower || !hasNumber || !hasSpecial) {
      setCreateError('Mật khẩu nhân viên phải chứa ít nhất 1 chữ hoa, 1 chữ thường, 1 số và 1 ký tự đặc biệt (!@#$%^&*).');
      return;
    }
    if (createForm.password !== createForm.confirmPassword) {
      setCreateError('Mật khẩu xác nhận không trùng khớp.');
      return;
    }

    setCreateLoading(true);
    try {
      const res = await userManagementService.createUser(createForm);
      if (res.success) {
        setSuccess('Tạo tài khoản nhân viên y tế mới thành công.');
        setShowCreateModal(false);
        setCreateForm({
          fullName: '',
          username: '',
          email: '',
          phone: '',
          roleId: ROLES.DOCTOR,
          password: '',
          confirmPassword: '',
          isActive: true,
        });
        loadData();
      } else {
        setCreateError(res.message || 'Không thể tạo tài khoản.');
      }
    } catch (err) {
      setCreateError(err.message || 'Lỗi khi gọi API tạo tài khoản.');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!userToToggle) return;
    setToggleLoading(true);
    try {
      const newStatus = !userToToggle.isActive;
      await userManagementService.toggleUserStatus(userToToggle, newStatus);
      setSuccess(`Tài khoản "${userToToggle.fullName}" đã được ${newStatus ? 'kích hoạt hoạt động' : 'tạm khóa thành công'}.`);
      setUserToToggle(null);
      loadData();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Thao tác thay đổi trạng thái tài khoản thất bại.');
      setUserToToggle(null);
    } finally {
      setToggleLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    setDeleteLoading(true);
    try {
      await userManagementService.deleteUser(userToDelete.id);
      setSuccess(`Đã xóa tài khoản "${userToDelete.fullName}" khỏi hệ thống.`);
      setUserToDelete(null);
      loadData();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Không thể xóa tài khoản. Vui lòng thử lại sau.');
      setUserToDelete(null);
    } finally {
      setDeleteLoading(false);
    }
  };

  const renderRoleBadge = (role, roleId) => {
    const id = resolveRoleId(roleId) ?? resolveRoleId(role);
    if (!id) return <Badge bg="light" className="text-dark border">Chưa phân vai trò</Badge>;
    const dark = id === ROLES.LAB || id === ROLES.RECEPTIONIST;
    return (
      <Badge bg={ROLE_BADGE_BG[id]} className={dark ? 'text-dark fw-semibold' : 'fw-semibold'}>
        {VIETNAMESE_ROLES[id] || ROLE_LABELS[id]}
      </Badge>
    );
  };

  return (
    <div className="w-100 py-2">

      <div className="bms-page-header-card">
        <div className="bms-page-header-content">

          <div className="bms-page-title-row">

            <h1 className="bms-page-title">
              Quản Lý Nhân Sự &amp; Phân Quyền Tài Khoản (IAM)
            </h1>
          </div>

        </div>
        <div className="bms-page-actions">
          <Button
            variant="primary"
            onClick={() => setShowCreateModal(true)}
            className="d-flex align-items-center gap-2 shadow-sm fw-semibold px-3 py-2"
            style={{
              borderRadius: 9999,
              background: '#1E60E6',
              borderColor: '#1E60E6',
              boxShadow: '0 4px 14px rgba(30, 96, 230, 0.25)',
              fontSize: '14px'
            }}
          >
            <Plus size={13} />
            <span>Thêm Tài Khoản Mới</span>
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="danger" dismissible onClose={() => setError('')} className="shadow-sm mb-4" style={{ borderRadius: 14 }}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert variant="success" dismissible onClose={() => setSuccess('')} className="shadow-sm mb-4" style={{ borderRadius: 14 }}>
          {success}
        </Alert>
      )}

      <Row className="g-3 mb-4">
        <Col xs={12} sm={6} md={3}>
          <div className="bms-kpi-quad-card">
            <div>
              <h6 className="bms-kpi-label">Tổng Tài Khoản Nhân Sự</h6>
              <div className="bms-kpi-value">{stats.total || safeUsers.length}</div>
              <div className="bms-kpi-sub text-muted">Toàn viện đang quản lý</div>
            </div>
            <div className="bms-kpi-icon-badge bms-kpi-icon-blue"><LucideUser size="1em" /></div>
          </div>
        </Col>
        <Col xs={12} sm={6} md={3}>
          <div className="bms-kpi-quad-card">
            <div>
              <h6 className="bms-kpi-label">Đang Hoạt Động</h6>
              <div className="bms-kpi-value text-success">{stats.active || safeUsers.filter(u => u.isActive).length}</div>
              <div className="bms-kpi-sub text-success">100% xác thực hợp lệ</div>
            </div>
            <div className="bms-kpi-icon-badge bms-kpi-icon-green"><LucideUnlock size="1em" /></div>
          </div>
        </Col>
        <Col xs={12} sm={6} md={3}>
          <div className="bms-kpi-quad-card">
            <div>
              <h6 className="bms-kpi-label">Đang Tạm Khóa</h6>
              <div className="bms-kpi-value text-danger">{stats.inactive || safeUsers.filter(u => !u.isActive).length}</div>
              <div className="bms-kpi-sub text-danger">Chặn truy cập trái phép</div>
            </div>
            <div className="bms-kpi-icon-badge bms-kpi-icon-rose"><LucideLock size="1em" /></div>
          </div>
        </Col>
        <Col xs={12} sm={6} md={3}>
          <div className="bms-kpi-quad-card">
            <div>
              <h6 className="bms-kpi-label">Bác Sĩ &amp; Kỹ Thuật Viên Lab</h6>
              <div className="bms-kpi-value">{countClinicalStaff(stats.byRole, safeUsers)}</div>
              <div className="bms-kpi-sub text-primary">Nhân lực chuyên môn y tế</div>
            </div>
            <div className="bms-kpi-icon-badge bms-kpi-icon-purple"><UserCog size="1em" /></div>
          </div>
        </Col>
      </Row>

      <div className="bms-filter-bar d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="bms-search-input-pill flex-grow-1" style={{ minWidth: '240px' }}>
          <LucideSearch className="bms-search-icon" size="1em" />
          <input
            type="text"
            placeholder="Tìm theo họ tên, email, tên đăng nhập hoặc số điện thoại..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              type="button"
              className="bms-search-clear"
              onClick={() => setSearchTerm('')}
              title="Xóa tìm kiếm"
            >
              <LucideX size={12} />
            </button>
          )}
        </div>
        <Form.Select
          size="sm"
          value={selectedRole}
          onChange={e => setSelectedRole(e.target.value)}
          style={{ width: 'auto', minWidth: '190px', borderRadius: '9999px', borderColor: 'rgba(203, 213, 225, 0.8)', fontSize: '13px', background: '#FFFFFF', paddingTop: '7px', paddingBottom: '7px' }}
        >
          <option value="all">-- Tất cả vai trò --</option>
          {ALL_ROLES.map(id => <option key={id} value={id}>{VIETNAMESE_ROLES[id] || ROLE_LABELS[id]}</option>)}
        </Form.Select>
        <Form.Select
          size="sm"
          value={selectedStatus}
          onChange={e => setSelectedStatus(e.target.value)}
          style={{ width: 'auto', minWidth: '175px', borderRadius: '9999px', borderColor: 'rgba(203, 213, 225, 0.8)', fontSize: '13px', background: '#FFFFFF', paddingTop: '7px', paddingBottom: '7px' }}
        >
          <option value="all">-- Tất cả trạng thái --</option>
          <option value="active">Đang hoạt động</option>
          <option value="inactive">Đang bị khóa</option>
        </Form.Select>
        <Button
          variant="outline-secondary"
          size="sm"
          className="rounded-pill px-3 py-2 flex-shrink-0"
          onClick={() => { setSearchTerm(''); setSelectedRole('all'); setSelectedStatus('all'); }}
        >
          Xóa bộ lọc
        </Button>
      </div>

      <div className="bms-table-standalone-section">
        <div className="bms-table-standalone-body">
          {loading ? (
            <div className="text-center py-3">
              <Spinner animation="border" variant="primary" />
              <div className="mt-2 text-muted small">Đang tải danh sách tài khoản nhân sự...</div>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="text-center py-3 text-muted">
              <LucideUser className="fs-1 text-secondary opacity-50 mb-3" size="1em" />
              <div>Không tìm thấy tài khoản nào phù hợp với bộ lọc.</div>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="bms-dash-table">
                <thead>
                  <tr>
                    <th className="ps-4">HỌ VÀ TÊN</th>
                    <th>EMAIL / USERNAME</th>
                    <th>SỐ ĐIỆN THOẠI</th>
                    <th>VAI TRÒ (ROLE)</th>
                    <th>TRẠNG THÁI</th>
                    <th className="text-end pe-4">THAO TÁC</th>
                  </tr>
                </thead>
                <tbody>
                  {usersPag.paginatedItems.map(user => (
                    <tr key={user.id}>
                      <td className="ps-4">
                        <div className="fw-semibold text-dark d-flex align-items-center gap-2 flex-wrap">
                          <span>{user.fullName || '—'}</span>
                          {user.employeeCode && (
                            <span className="badge bg-light text-secondary border font-monospace" style={{ fontSize: '11px' }}>
                              {user.employeeCode}
                            </span>
                          )}
                        </div>
                        <small className="font-monospace text-primary">{user.username}</small>
                        {(user.department || user.licenseNumber) && (
                          <div className="text-muted" style={{ fontSize: '11.5px' }}>
                            {[user.department, user.licenseNumber ? `CCHN: ${user.licenseNumber}` : ''].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="text-dark small">{user.email || '—'}</div>
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums' }}>{user.phone || '—'}</td>
                      <td>{renderRoleBadge(user.role, user.roleId)}</td>
                      <td>
                        {user.isActive ? (
                          <span className="bms-pill-badge bms-pill-success">
                            Đang hoạt động
                          </span>
                        ) : (
                          <span className="bms-pill-badge bms-pill-stat">
                            Đang bị khóa
                          </span>
                        )}
                      </td>
                      <td className="text-end pe-4">
                        {(() => {
                          const isOwnAccount = currentActorId && String(user.id || '').trim() === currentActorId;
                          const isPatientAccount = (resolveRoleId(user.roleId) ?? resolveRoleId(user.role)) === ROLES.PATIENT;
                          return (
                            <div className="d-flex justify-content-end gap-1">
                              {isPatientAccount ? (
                                <span
                                  className="bms-pill-badge bms-pill-stat"
                                  title="Hồ sơ thông tin bệnh nhân được bảo mật — chỉ Bác sĩ được phép mở xem khám"
                                >
                                  Hồ sơ bảo mật
                                </span>
                              ) : (
                                <Button
                                  variant="outline-primary"
                                  size="sm"
                                  title="Xem chi tiết & Phân quyền chuyên môn"
                                  onClick={() => handleOpenUserDetail(user)}
                                  className="rounded-pill px-3 py-1 fw-semibold"
                                  style={{ fontSize: '12px' }}
                                >
                                  Chi tiết
                                </Button>
                              )}
                              <Button
                                variant={user.isActive ? "outline-warning" : "outline-success"}
                                size="sm"
                                disabled={isOwnAccount}
                                title={isOwnAccount ? "Không thể tự khóa tài khoản Quản trị viên đang đăng nhập" : (user.isActive ? "Tạm khóa tài khoản" : "Mở khóa tài khoản")}
                                onClick={() => setUserToToggle(user)}
                                className="rounded-pill px-2.5 py-1"
                                style={{ fontSize: '12px' }}
                              >
                                {user.isActive ? <LucideLock size={12} /> : <LucideUnlock size={12} />}
                              </Button>
                              <Button
                                variant="outline-danger"
                                size="sm"
                                disabled={isOwnAccount}
                                title={isOwnAccount ? "Không thể tự xóa tài khoản Quản trị viên đang đăng nhập" : "Xóa tài khoản khỏi hệ thống"}
                                onClick={() => setUserToDelete(user)}
                                className="rounded-pill px-2.5 py-1"
                                style={{ fontSize: '12px' }}
                              >
                                <Trash2 size={12} />
                              </Button>
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <TablePagination
                page={usersPag.page}
                totalPages={usersPag.totalPages}
                totalItems={usersPag.totalItems}
                pageSize={usersPag.pageSize}
                onPageChange={usersPag.setPage}
                onPageSizeChange={usersPag.setPageSize}
                itemLabel="tài khoản"
              />
            </div>
          )}
        </div>
      </div>

      {selectedUser && (
        <UnifiedUserInfoModal
          show={showDetailModal}
          onHide={() => { setShowDetailModal(false); setSelectedUser(null); }}
          user={selectedUser}
          labRooms={labRooms}
          onSaveAccount={handleSaveAccount}
          onSavePassword={handleSavePassword}
        />
      )}

      <Modal show={showCreateModal} onHide={() => setShowCreateModal(false)} centered size="lg">
        <Modal.Header closeButton className="bg-light">
          <Modal.Title className="fs-5">
            <Plus className="text-primary me-2" size="1em" /> Tạo Tài Khoản Nhân Viên / Người Dùng Mới
          </Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleCreateUser}>
          <Modal.Body>
            {createError && <Alert variant="danger">{createError}</Alert>}
            <Row className="g-3">
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Họ và tên nhân sự <span className="text-danger">*</span></Form.Label>
                  <Form.Control
                    required
                    placeholder="VD: Bác sĩ Nguyễn Văn A"
                    value={createForm.fullName}
                    onChange={e => setCreateForm({ ...createForm, fullName: e.target.value })}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Tên đăng nhập</Form.Label>
                  <Form.Control
                    placeholder="Tùy chọn (mặc định lấy theo email)"
                    value={createForm.username}
                    onChange={e => setCreateForm({ ...createForm, username: e.target.value })}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Email cơ quan <span className="text-danger">*</span></Form.Label>
                  <Form.Control
                    required
                    type="email"
                    placeholder="example@bms.health.vn"
                    value={createForm.email}
                    onChange={e => setCreateForm({ ...createForm, email: e.target.value })}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Số điện thoại liên hệ</Form.Label>
                  <Form.Control
                    placeholder="VD: 0912345678"
                    value={createForm.phone}
                    onChange={e => setCreateForm({ ...createForm, phone: e.target.value })}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Vai trò hệ thống <span className="text-danger">*</span></Form.Label>
                  <Form.Select
                    value={createForm.roleId}
                    onChange={e => setCreateForm({ ...createForm, roleId: Number(e.target.value) })}
                  >
                    {ALL_ROLES.map(id => (
                      <option key={id} value={id}>{VIETNAMESE_ROLES[id] || ROLE_LABELS[id]}</option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Trạng thái khởi tạo</Form.Label>
                  <Form.Select
                    value={createForm.isActive ? 'true' : 'false'}
                    onChange={e => setCreateForm({ ...createForm, isActive: e.target.value === 'true' })}
                  >
                    <option value="true">Kích hoạt hoạt động ngay</option>
                    <option value="false">Tạm khóa tài khoản</option>
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Mật khẩu khởi tạo <span className="text-danger">*</span></Form.Label>
                  <Form.Control
                    required
                    type="password"
                    placeholder="Tối thiểu 8 ký tự (hoa, thường, số, ký tự đặc biệt)"
                    value={createForm.password}
                    onChange={e => setCreateForm({ ...createForm, password: e.target.value })}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="fw-semibold">Xác nhận mật khẩu <span className="text-danger">*</span></Form.Label>
                  <Form.Control
                    required
                    type="password"
                    placeholder="Nhập lại đúng mật khẩu khởi tạo"
                    value={createForm.confirmPassword}
                    onChange={e => setCreateForm({ ...createForm, confirmPassword: e.target.value })}
                  />
                </Form.Group>
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer className="bg-light">
            <Button variant="outline-secondary" onClick={() => setShowCreateModal(false)}>Hủy Bỏ</Button>
            <Button variant="primary" type="submit" disabled={createLoading} className="fw-semibold">
              {createLoading ? <Spinner size="sm" animation="border" className="me-2" /> : <LucideSave className="me-1" size="1em" />}
              Lưu Tài Khoản
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      <Modal show={Boolean(userToToggle)} onHide={() => setUserToToggle(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title className="fs-5">
            {userToToggle?.isActive ? <LucideLock className="text-warning me-2" size="1em" /> : <LucideUnlock className="text-success me-2" size="1em" />}
            Xác Nhận Thay Đổi Trạng Thái Tài Khoản
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          Bạn có chắc chắn muốn <strong>{userToToggle?.isActive ? 'tạm khóa' : 'kích hoạt'}</strong> tài khoản của{' '}
          <strong>{userToToggle?.fullName}</strong> ({userToToggle?.email}) không?
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setUserToToggle(null)}>Đóng</Button>
          <Button
            variant={userToToggle?.isActive ? 'warning' : 'success'}
            onClick={handleConfirmToggleStatus}
            disabled={toggleLoading}
            className="fw-semibold"
          >
            {toggleLoading ? <Spinner size="sm" animation="border" className="me-1" /> : null}
            Xác Nhận {userToToggle?.isActive ? 'Khóa' : 'Kích Hoạt'}
          </Button>
        </Modal.Footer>
      </Modal>

      <Modal show={Boolean(userToDelete)} onHide={() => setUserToDelete(null)} centered>
        <Modal.Header closeButton className="bg-danger bg-opacity-10 text-danger">
          <Modal.Title className="fs-5">
            <Trash2 className="me-2" size="1em" /> Xác Nhận Xóa Tài Khoản
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          Hành động này sẽ xóa vĩnh viễn tài khoản <strong>{userToDelete?.fullName}</strong> ({userToDelete?.email}).
          <br />
          <span className="text-danger small fw-semibold">
            Lưu ý: Dữ liệu phân quyền và lịch sử hoạt động y tế có thể bị ảnh hưởng.
          </span>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setUserToDelete(null)}>Hủy Bỏ</Button>
          <Button variant="danger" onClick={handleConfirmDelete} disabled={deleteLoading} className="fw-semibold">
            {deleteLoading ? <Spinner size="sm" animation="border" className="me-1" /> : null}
            Xóa Vĩnh Viễn
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}
