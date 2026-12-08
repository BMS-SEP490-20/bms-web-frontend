/**
 * @file CheckInPage.jsx
 * @description Clinical Patient Directory, Walk-In Guest Registration (UC25 - Create Guest Profile),
 * @issue I2-017 | BR-078 | Assignee: Hứa Khánh Duy | Reviewer: Võ Gia Huy
 * and Patient Information Viewer (UC30 - View Patient Information).
 * Follows the unified BMS dashboard & popup modal pattern.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLES, hasRole, getStoredUser } from '../../../constants/roles';
import {
  Card, Row, Col, Table, Badge, Button, Form, InputGroup,
  Modal, Spinner, Alert, Pagination, Nav
} from 'react-bootstrap';
import { UserPlus, Search, IdCard, User, Phone, Droplet, HeartPulse, FileText, CalendarCheck, AlertTriangle, CheckCircle2, Eye, RefreshCw, ShieldCheck, Users, UserCheck, X as LucideX, TestTube2, Clock, Hospital, Stethoscope, XCircle } from 'lucide-react';
import {
  searchPatients,
  getPatientById,
  createGuestProfile
} from '../../../services/patientService';
import { fetchTrackingByCode } from '../../patient/api/trackingApi';
import PageHeader from '../../../components/ui/PageHeader';
import StatRow from '../../../components/ui/StatRow';

const INITIAL_GUEST_FORM = {
  fullName: '',
  dateOfBirth: '',
  gender: 'Male',
  phoneNumber: '',
  email: '',
  identityNumber: '',
  bloodType: 'Unknown',
  address: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  allergiesText: '',
  medicalHistory: '',
  heightCm: '',
  weightKg: '',
  bloodPressure: '',
  heartRateBpm: '',
  temperatureC: '',
  spo2Percent: ''
};

function formatDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('vi-VN');
}

function formatDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('vi-VN');
}

function formatGenderLabel(g) {
  if (!g) return 'Chưa cập nhật';
  const n = String(g).trim().toLowerCase();
  if (n === 'male' || n === 'nam' || n === 'm') return 'Nam';
  if (n === 'female' || n === 'nữ' || n === 'nu' || n === 'f') return 'Nữ';
  if (n === 'other' || n === 'khác' || n === 'khac') return 'Khác';
  if (n === 'unknown' || n === 'chưa rõ') return 'Chưa cập nhật';
  return String(g);
}

function formatBloodType(bt) {
  if (!bt) return 'Chưa xác định';
  const s = String(bt).trim();
  if (!s || s.toLowerCase() === 'unknown' || s.toLowerCase() === 'chưa rõ') return 'Chưa xác định';
  return s;
}

function isKnownBloodType(bt) {
  return formatBloodType(bt) !== 'Chưa xác định';
}

function formatDobAndAge(dob, age) {
  const dobText = formatDate(dob);
  const hasAge = age !== null && age !== undefined && age !== '' && !Number.isNaN(Number(age));
  if (dobText === '—' && !hasAge) return 'Chưa cập nhật';
  if (dobText === '—') return `${age} tuổi`;
  return hasAge ? `${dobText} (${age} tuổi)` : dobText;
}

function formatAppointmentStatusVi(status) {
  const map = {
    Pending: 'Chờ xác nhận',
    Confirmed: 'Đã xác nhận',
    CheckedIn: 'Đã tiếp đón',
    InProgress: 'Đang khám / Xét nghiệm',
    WaitingForSample: 'Chờ lấy mẫu',
    SampleCollected: 'Đã lấy mẫu',
    Completed: 'Hoàn tất',
    Cancelled: 'Đã hủy',
    NoShow: 'Không đến',
  };
  return map[status] || status || 'Chờ xử lý';
}

/**
 * Returns Bootstrap subtle pill badge classes for an appointment status.
 * @param {string} status Appointment status key.
 * @returns {string} CSS class string.
 */
function getAppointmentStatusClass(status) {
  switch (status) {
    case 'Completed':
      return 'bg-success-subtle text-success border border-success-subtle';
    case 'InProgress':
    case 'SampleCollected':
      return 'bg-primary-subtle text-primary border border-primary-subtle';
    case 'Confirmed':
    case 'CheckedIn':
      return 'bg-info-subtle text-dark border border-info-subtle';
    case 'Cancelled':
    case 'NoShow':
      return 'bg-danger-subtle text-danger border border-danger-subtle';
    default:
      return 'bg-warning-subtle text-dark border border-warning';
  }
}

function formatPaymentStatusVi(status) {
  const map = {
    Paid: 'Đã thanh toán',
    Unpaid: 'Chưa thanh toán',
    Pending: 'Chờ thanh toán',
    PendingPayment: 'Chờ thanh toán',
    PartiallyPaid: 'Thanh toán một phần',
    Refunded: 'Đã hoàn tiền',
  };
  return map[status] || 'Chưa thanh toán';
}

/**
 * Maps a specimen tracking step status to Vietnamese label and Bootstrap styling classes.
 * @param {string|number} status Step status value from tracking API.
 * @returns {{ label: string, badgeClass: string, cardClass: string }} Display metadata.
 */
function getTrackingStepMeta(status) {
  if (status === 'Completed' || status === 2) {
    return {
      label: 'Hoàn tất',
      badgeClass: 'bg-success-subtle text-success border border-success-subtle',
      cardClass: 'border-success-subtle bg-white',
    };
  }
  if (status === 'InProgress' || status === 1) {
    return {
      label: 'Đang thực hiện',
      badgeClass: 'bg-primary-subtle text-primary border border-primary-subtle',
      cardClass: 'border-primary bg-primary-subtle bg-opacity-10',
    };
  }
  if (status === 'Warning' || status === 3) {
    return {
      label: 'Cảnh báo',
      badgeClass: 'bg-warning-subtle text-dark border border-warning',
      cardClass: 'border-warning bg-white',
    };
  }
  if (status === 'Rejected' || status === 4) {
    return {
      label: 'Từ chối',
      badgeClass: 'bg-danger-subtle text-danger border border-danger-subtle',
      cardClass: 'border-danger-subtle bg-white',
    };
  }
  return {
    label: 'Chờ xử lý',
    badgeClass: 'bg-light text-muted border',
    cardClass: 'border bg-light bg-opacity-50',
  };
}

export default function CheckInPage() {
  const navigate = useNavigate();

  const [patients, setPatients] = useState([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(12);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [guestFilter, setGuestFilter] = useState('ALL');
  const [genderFilter, setGenderFilter] = useState('ALL');
  const [bloodTypeFilter, setBloodTypeFilter] = useState('ALL');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [quickLookupId, setQuickLookupId] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);

  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [activeDetailTab, setActiveDetailTab] = useState('summary');

  const [showTrackingModal, setShowTrackingModal] = useState(false);
  const [trackingLookupId, setTrackingLookupId] = useState('');
  const [trackingData, setTrackingData] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [guestForm, setGuestForm] = useState(INITIAL_GUEST_FORM);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');
  const [duplicateMatches, setDuplicateMatches] = useState([]);
  const [ignoreDuplicate, setIgnoreDuplicate] = useState(false);

  const canCreateGuest = React.useMemo(() => hasRole(getStoredUser(), ROLES.RECEPTIONIST), []);
  const canViewClinicalRecords = React.useMemo(() => hasRole(getStoredUser(), ROLES.DOCTOR), []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('action') === 'create-guest' && canCreateGuest) {
        setShowCreateModal(true);
      }
    } catch {
    }
  }, [canCreateGuest]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await searchPatients({
        search: debouncedSearch || undefined,
        isGuest: guestFilter !== 'ALL' ? guestFilter : undefined,
        gender: genderFilter !== 'ALL' ? genderFilter : undefined,
        bloodType: bloodTypeFilter !== 'ALL' ? bloodTypeFilter : undefined,
        page,
        pageSize,
      });

      const items = res?.items || res?.data || [];
      const sortedItems = [...items].sort((a, b) => {
        const tA = new Date(a?.createdAt || a?.updatedAt || 0).getTime() || 0;
        const tB = new Date(b?.createdAt || b?.updatedAt || 0).getTime() || 0;
        if (tB !== tA) return tB - tA;
        return String(b?.patientCode || b?.id || '').localeCompare(String(a?.patientCode || a?.id || ''));
      });
      setPatients(sortedItems);
      setTotalItems(res?.totalItems ?? items.length);
      setTotalPages(res?.totalPages || Math.ceil((res?.totalItems || items.length) / pageSize) || 1);
    } catch (err) {
      setErrorMsg(err.message || 'Không thể tải danh sách hồ sơ bệnh nhân.');
      setPatients([]);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, guestFilter, genderFilter, bloodTypeFilter, page, pageSize]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  const handleViewPatient = async (patientOrId) => {
    const id = typeof patientOrId === 'string'
      ? patientOrId
      : (patientOrId?.id || patientOrId?.patientCode || patientOrId?.identityNumber);

    if (!id) return;

    setActiveDetailTab('summary');
    setSelectedAppointment(null);
    setDetailError('');
    if (typeof patientOrId === 'object' && patientOrId !== null) {
      setSelectedPatient(patientOrId);
    } else {
      setSelectedPatient(null);
    }
    setShowViewModal(true);
    setDetailLoading(true);

    try {
      const fullData = await getPatientById(id);
      setSelectedPatient(fullData);
    } catch (err) {
      setDetailError(err.message || 'Không thể tải thông tin chi tiết bệnh nhân.');
    } finally {
      setDetailLoading(false);
    }
  };

  /**
   * Opens the specimen progress tracking popup and fetches 6-stage tracking details.
   * @param {string} identifier Appointment ID, order number, or sample barcode.
   */
  const handleOpenTrackingModal = async (identifier) => {
    const code = String(identifier || '').trim();
    if (!code) return;

    setTrackingLookupId(code);
    setTrackingData(null);
    setTrackingError('');
    setShowTrackingModal(true);
    setTrackingLoading(true);

    try {
      const data = await fetchTrackingByCode(code);
      if (data) {
        setTrackingData(data);
      } else {
        setTrackingError(`Chưa có dữ liệu tiến độ mẫu xét nghiệm cho mã ${code}.`);
      }
    } catch (err) {
      setTrackingError(err?.message || 'Không thể tải tiến độ mẫu xét nghiệm.');
    } finally {
      setTrackingLoading(false);
    }
  };

  const handleQuickLookupSubmit = async (e) => {
    e.preventDefault();
    if (!quickLookupId.trim()) return;
    setLookupLoading(true);
    setErrorMsg('');
    try {
      const found = await getPatientById(quickLookupId.trim());
      setSelectedPatient(found);
      setSelectedAppointment(null);
      setActiveDetailTab('summary');
      setDetailError('');
      setShowViewModal(true);
    } catch (err) {
      setErrorMsg(`Tra cứu "${quickLookupId.trim()}": ${err.message}`);
    } finally {
      setLookupLoading(false);
    }
  };

  useEffect(() => {
    if (!showCreateModal) return;
    const query = guestForm.identityNumber.trim() || guestForm.phoneNumber.trim() || guestForm.fullName.trim();
    if (!query || query.length < 4) {
      setDuplicateMatches([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await searchPatients({ search: query, page: 1, pageSize: 3 });
        setDuplicateMatches(res?.items || []);
        setIgnoreDuplicate(false);
      } catch {
        setDuplicateMatches([]);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [showCreateModal, guestForm.identityNumber, guestForm.phoneNumber, guestForm.fullName]);

  const handleOpenCreateGuestModal = () => {
    if (!canCreateGuest) {
      setErrorMsg('Chức năng Tạo Hồ Sơ Khách Vãng Lai yêu cầu quyền Lễ Tân. Vui lòng đăng nhập với tài khoản Lễ Tân để thực hiện.');
      return;
    }
    setGuestForm(INITIAL_GUEST_FORM);
    setCreateError('');
    setDuplicateMatches([]);
    setIgnoreDuplicate(false);
    setShowCreateModal(true);
  };

  const handleGuestFieldChange = (field, value) => {
    setGuestForm(prev => ({ ...prev, [field]: value }));
  };

  const handleCreateGuestSubmit = async (e) => {
    e.preventDefault();
    setCreateError('');

    if (!guestForm.fullName.trim() || guestForm.fullName.trim().length < 2) {
      setCreateError('Vui lòng nhập họ và tên bệnh nhân (tối thiểu 2 ký tự).');
      return;
    }
    if (!guestForm.dateOfBirth) {
      setCreateError('Vui lòng chọn ngày sinh của bệnh nhân.');
      return;
    }
    const dobDate = new Date(guestForm.dateOfBirth);
    const nowDate = new Date();
    const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    const min18Date = new Date(nowDate.getFullYear() - 18, nowDate.getMonth(), nowDate.getDate());
    if (dobDate >= todayStart) {
      setCreateError('Ngày sinh không được ở ngày hiện tại hoặc tương lai.');
      return;
    }
    if (dobDate > min18Date) {
      setCreateError('Người đăng ký phải đủ từ 18 tuổi trở lên tính đến hiện tại.');
      return;
    }
    const phoneClean = guestForm.phoneNumber.trim();
    if (!/^0[35789][0-9]{8}$/.test(phoneClean)) {
      setCreateError('Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.');
      return;
    }
    const idCardClean = guestForm.identityNumber.trim();
    if (idCardClean && !/^[0-9]{12}$/.test(idCardClean)) {
      setCreateError('Số CCCD phải gồm đúng 12 chữ số (hoặc để trống nếu khách chưa có CCCD).');
      return;
    }
    const emergPhoneClean = guestForm.emergencyContactPhone.trim();
    if (emergPhoneClean && !/^(\+84|0)[0-9]{8,10}$/.test(emergPhoneClean)) {
      setCreateError('Số điện thoại liên hệ khẩn cấp không đúng định dạng.');
      return;
    }

    const allergies = guestForm.allergiesText
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const hasVitals =
      guestForm.heightCm !== '' ||
      guestForm.weightKg !== '' ||
      guestForm.bloodPressure.trim() !== '' ||
      guestForm.heartRateBpm !== '' ||
      guestForm.temperatureC !== '' ||
      guestForm.spo2Percent !== '';

    const payload = {
      fullName: guestForm.fullName.trim(),
      dateOfBirth: new Date(guestForm.dateOfBirth + 'T00:00:00Z').toISOString(),
      gender: guestForm.gender,
      phoneNumber: phoneClean,
      email: guestForm.email.trim() || null,
      identityNumber: idCardClean || null,
      bloodType: guestForm.bloodType || 'Unknown',
      address: guestForm.address.trim() || null,
      emergencyContactName: guestForm.emergencyContactName.trim() || null,
      emergencyContactPhone: emergPhoneClean || null,
      medicalHistory: guestForm.medicalHistory.trim() || null,
      allergies: allergies.length > 0 ? allergies : null,
      vitals: hasVitals
        ? {
          heightCm: guestForm.heightCm !== '' ? Number(guestForm.heightCm) : null,
          weightKg: guestForm.weightKg !== '' ? Number(guestForm.weightKg) : null,
          bloodPressure: guestForm.bloodPressure.trim() || null,
          heartRateBpm: guestForm.heartRateBpm !== '' ? Number(guestForm.heartRateBpm) : null,
          temperatureC: guestForm.temperatureC !== '' ? Number(guestForm.temperatureC) : null,
          spo2Percent: guestForm.spo2Percent !== '' ? Number(guestForm.spo2Percent) : null,
        }
        : null,
    };

    setCreateLoading(true);
    try {
      const created = await createGuestProfile(payload);
      setShowCreateModal(false);
      setSuccessMsg(
        `Đã tạo hồ sơ khách vãng lai thành công: ${created.fullName} (Mã BN: ${created.patientCode || created.id})`
      );
      await loadPatients();

      setSelectedPatient(created);
      setActiveDetailTab('summary');
      setShowViewModal(true);
    } catch (err) {
      setCreateError(err.message || 'Không thể tạo hồ sơ khách vãng lai.');
    } finally {
      setCreateLoading(false);
    }
  };

  const guestCount = patients.filter(p => p.isGuest).length;
  const registeredCount = patients.filter(p => !p.isGuest).length;

  return (
    <div className="w-100 py-1">

      <div className="bms-page-header-card mb-4">
        <div className="bms-page-header-content">

          <div className="bms-page-title-row">

            <h1 className="bms-page-title">
              Quản Lý Hồ Sơ Bệnh Nhân &amp; Tiếp Nhận Khách Vãng Lai
            </h1>
          </div>

        </div>
        <div className="bms-page-actions">
          {canCreateGuest && (
            <Button
              size="sm"
              className="fw-semibold text-white rounded-pill px-3 py-2 d-flex align-items-center gap-2 shadow-sm"
              onClick={() => navigate('/receptionist/create-patient')}
              id="btn-create-guest-profile"
              style={{
                backgroundColor: '#1E60E6',
                border: 'none',
                boxShadow: '0 4px 14px rgba(30, 96, 230, 0.25)'
              }}
            >
              <UserPlus size={13} />
              <span>+ Tạo Hồ Sơ Khách</span>
            </Button>
          )}
        </div>
      </div>

      {successMsg && (
        <Alert variant="success" dismissible onClose={() => setSuccessMsg('')} className="mb-3 rounded-3 shadow-sm">
          {successMsg}
        </Alert>
      )}
      {errorMsg && (
        <Alert variant="danger" dismissible onClose={() => setErrorMsg('')} className="mb-3 rounded-3 shadow-sm">
          {errorMsg}
        </Alert>
      )}

      <Row className="g-3 mb-4">
        <Col xs={12} sm={6} md={3}>
          <div className="bms-kpi-quad-card">
            <div>
              <h6 className="bms-kpi-label">Tổng Hồ Sơ Bệnh Nhân</h6>
              <div className="bms-kpi-value">{totalItems}</div>
              <div className="bms-kpi-sub text-muted">Toàn hệ thống lưu trữ</div>
            </div>
            <div className="bms-kpi-icon-badge bms-kpi-icon-blue"><Users  size="1em"/></div>
          </div>
        </Col>
        <Col xs={12} sm={6} md={3}>
          <div className="bms-kpi-quad-card">
            <div>
              <h6 className="bms-kpi-label">Khách Vãng Lai</h6>
              <div className="bms-kpi-value text-primary">{guestCount}</div>
              <div className="bms-kpi-sub text-primary">Tiếp nhận tại quầy</div>
            </div>
            <div className="bms-kpi-icon-badge bms-kpi-icon-purple"><User  size="1em"/></div>
          </div>
        </Col>
        <Col xs={12} sm={6} md={3}>
          <div className="bms-kpi-quad-card">
            <div>
              <h6 className="bms-kpi-label">Đã Có Tài Khoản BMS</h6>
              <div className="bms-kpi-value text-success">{registeredCount}</div>
              <div className="bms-kpi-sub text-success">Đồng bộ cổng bệnh nhân</div>
            </div>
            <div className="bms-kpi-icon-badge bms-kpi-icon-green"><UserCheck  size="1em"/></div>
          </div>
        </Col>
        <Col xs={12} sm={6} md={3}>
          <div className="bms-kpi-quad-card">
            <div>
              <h6 className="bms-kpi-label">Đã Xác Minh CCCD</h6>
              <div className="bms-kpi-value">{patients.filter((p) => Boolean(p.citizenId || p.cccd)).length}</div>
              <div className="bms-kpi-sub text-success">Trên {patients.length} hồ sơ đang hiển thị</div>
            </div>
            <div className="bms-kpi-icon-badge bms-kpi-icon-rose"><ShieldCheck  size="1em"/></div>
          </div>
        </Col>
      </Row>

      <Card className="border-0 shadow-sm rounded-4 mb-4 bg-white overflow-hidden">
        <Card.Header className="bg-white border-bottom py-3 px-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 w-100">
            <div>
              <h5 className="fw-bold mb-1 text-dark d-flex align-items-center gap-2">
                <User style={{ color: '#1E60E6' }}  size="1em"/>
                Danh Sách Hồ Sơ Bệnh Nhân &amp; Khách Vãng Lai
              </h5>
              <div className="text-muted small">
                Hiển thị {patients.length} / {totalItems} hồ sơ bệnh nhân trong hệ thống
              </div>
            </div>
          </div>
        </Card.Header>

        <Card.Body className="p-0">

          <div className="bms-filter-bar d-flex flex-wrap align-items-center gap-2">
            <div className="bms-search-input-pill flex-grow-1" style={{ minWidth: '240px' }}>
              <Search className="bms-search-icon" size="1em" />
              <input
                type="text"
                placeholder="Tìm theo Họ tên, Mã BN, Số điện thoại, CCCD hoặc Email..."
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
              size="sm"
              value={guestFilter}
              className="rounded-pill"
              style={{ width: 'auto', minWidth: '185px', backgroundColor: '#FFFFFF', fontSize: '13.5px', paddingTop: '7px', paddingBottom: '7px' }}
              onChange={(e) => {
                setGuestFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">Tất cả loại hồ sơ</option>
              <option value="true">Khách vãng lai</option>
              <option value="false">Bệnh nhân có tài khoản</option>
            </Form.Select>

            <Form.Select
              size="sm"
              value={genderFilter}
              className="rounded-pill"
              style={{ width: 'auto', minWidth: '140px', backgroundColor: '#FFFFFF', fontSize: '13.5px', paddingTop: '7px', paddingBottom: '7px' }}
              onChange={(e) => {
                setGenderFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">Mọi giới tính</option>
              <option value="Male">Nam</option>
              <option value="Female">Nữ</option>
              <option value="Other">Khác</option>
            </Form.Select>

            <Form.Select
              size="sm"
              value={bloodTypeFilter}
              className="rounded-pill"
              style={{ width: 'auto', minWidth: '145px', backgroundColor: '#FFFFFF', fontSize: '13.5px', paddingTop: '7px', paddingBottom: '7px' }}
              onChange={(e) => {
                setBloodTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">Mọi nhóm máu</option>
              <option value="O+">Nhóm máu O+</option>
              <option value="A+">Nhóm máu A+</option>
              <option value="B+">Nhóm máu B+</option>
              <option value="AB+">Nhóm máu AB+</option>
              <option value="O-">Nhóm máu O-</option>
              <option value="A-">Nhóm máu A-</option>
              <option value="B-">Nhóm máu B-</option>
              <option value="AB-">Nhóm máu AB-</option>
            </Form.Select>
          </div>

          <div className="table-responsive">
            <Table hover className="align-middle mb-0">
              <thead style={{ backgroundColor: '#F8FAFC' }}>
                <tr>
                  <th className="ps-4 py-3" style={{ color: '#475569', fontWeight: '600' }}>Mã Hồ Sơ</th>
                  <th className="py-3" style={{ color: '#475569', fontWeight: '600' }}>Họ và Tên Bệnh Nhân</th>
                  <th className="py-3" style={{ color: '#475569', fontWeight: '600' }}>Phân Loại</th>
                  <th className="py-3" style={{ color: '#475569', fontWeight: '600' }}>Ngày Sinh / Giới Tính</th>
                  <th className="py-3" style={{ color: '#475569', fontWeight: '600' }}>Số Điện Thoại</th>
                  <th className="py-3" style={{ color: '#475569', fontWeight: '600' }}>Số CCCD / CMND</th>
                  <th className="text-center py-3" style={{ color: '#475569', fontWeight: '600' }}>Nhóm Máu</th>
                  <th className="text-end pe-4 py-3" style={{ color: '#475569', fontWeight: '600' }}>Thao Tác</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="8" className="text-center py-3">
                      <Spinner animation="border" size="sm" className="me-2" style={{ color: '#1E60E6' }} />
                      <span className="text-muted">Đang tải danh sách hồ sơ bệnh nhân...</span>
                    </td>
                  </tr>
                ) : patients.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="text-center py-3 text-muted">
                      <User className="fs-2 d-block mx-auto mb-2 opacity-50" style={{ color: '#64748B' }}  size="1em"/>
                      Không tìm thấy hồ sơ bệnh nhân nào phù hợp. Bạn có thể tạo mới Hồ Sơ Khách Vãng Lai.
                    </td>
                  </tr>
                ) : (
                  patients.map((pt) => {
                    const knownBlood = isKnownBloodType(pt.bloodType);
                    const primaryCode = pt.patientCode || pt.id;
                    const showSubId = pt.id && pt.patientCode && pt.id !== pt.patientCode;
                    return (
                    <tr key={pt.id || pt.patientCode} style={{ borderBottom: '1px solid #EEF2F6' }}>
                      <td className="ps-4 py-3">
                        <div className="fw-bold font-monospace" style={{ color: '#1E60E6' }}>{primaryCode}</div>
                        {showSubId && <small className="text-muted font-monospace">{pt.id}</small>}
                      </td>
                      <td className="py-3">
                        <div className="fw-bold text-dark">{pt.fullName}</div>
                        {pt.email && <small className="text-muted">{pt.email}</small>}
                      </td>
                      <td className="py-3">
                        {pt.isGuest ? (
                          <span className="badge px-3 py-1.5" style={{ backgroundColor: 'rgba(231, 188, 76, 0.15)', color: '#b48316', borderRadius: '9999px', fontWeight: '600' }}>
                            Khách vãng lai
                          </span>
                        ) : (
                          <span className="badge px-3 py-1.5" style={{ backgroundColor: 'rgba(145, 222, 131, 0.2)', color: '#2b8a3e', borderRadius: '9999px', fontWeight: '600' }}>
                            Thành viên chính thức
                          </span>
                        )}
                      </td>
                      <td className="py-3">
                        <div>{formatDobAndAge(pt.dateOfBirth, pt.age)}</div>
                        <small className="text-muted">{formatGenderLabel(pt.gender)}</small>
                      </td>
                      <td className="font-monospace py-3" style={{ fontVariantNumeric: 'tabular-nums' }}>{pt.phoneNumber || '—'}</td>
                      <td className="font-monospace py-3" style={{ fontVariantNumeric: 'tabular-nums' }}>{pt.identityNumber || '—'}</td>
                      <td className="text-center py-3">
                        <span
                          className="badge px-2.5 py-1.5"
                          style={
                            knownBlood
                              ? { backgroundColor: 'rgba(239, 68, 68, 0.1)', color: '#dc2626', borderRadius: '9999px' }
                              : { backgroundColor: '#F1F5F9', color: '#64748B', borderRadius: '9999px', fontWeight: 500 }
                          }
                        >
                          {knownBlood && <Droplet className="me-1" size="1em" />}
                          {formatBloodType(pt.bloodType)}
                        </span>
                      </td>
                      <td className="text-end pe-4 py-3">
                        <Button
                          variant="outline-primary"
                          size="sm"
                          style={{ borderRadius: '9999px', borderColor: '#1E60E6', color: '#1E60E6' }}
                          onClick={() => handleViewPatient(pt)}
                        >
                          <Eye className="me-1"  size="1em"/> Xem Chi Tiết
                        </Button>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </Table>
          </div>

          {totalPages > 1 && (
            <div className="border-top p-3 d-flex justify-content-between align-items-center" style={{ backgroundColor: '#F8FAFC', borderColor: 'rgba(241, 245, 249, 1)' }}>
              <small className="text-muted">
                Trang <strong>{page}</strong> / <strong>{totalPages}</strong> (Tổng {totalItems} hồ sơ)
              </small>
              <Pagination size="sm" className="m-0">
                <Pagination.Prev disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} />
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pNum) => (
                  <Pagination.Item key={pNum} active={pNum === page} onClick={() => setPage(pNum)}>
                    {pNum}
                  </Pagination.Item>
                ))}
                <Pagination.Next disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} />
              </Pagination>
            </div>
          )}
        </Card.Body>
      </Card>

      <Modal
        show={showCreateModal}
        onHide={() => !createLoading && setShowCreateModal(false)}
        centered
        size="lg"
        backdrop="static"
      >
        <Form onSubmit={handleCreateGuestSubmit}>
          <Modal.Header closeButton={!createLoading} style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid rgba(15, 23, 42, 0.05)' }}>
            <Modal.Title className="h5 fw-bold text-dark d-flex align-items-center gap-2 mb-0">
              <UserPlus style={{ color: '#1E60E6' }}  size="1em"/>
              <span>Tạo Hồ Sơ Bệnh Nhân Khách Vãng Lai</span>
            </Modal.Title>
          </Modal.Header>

          <Modal.Body style={{ maxHeight: '78vh', overflowY: 'auto' }}>
            <Alert variant="info" className="py-2 px-3 small mb-3" style={{ borderRadius: '12px' }}>
              <strong>Hồ sơ khách vãng lai:</strong> Dành cho bệnh nhân đến trực tiếp phòng khám chưa có tài khoản BMS. Hồ sơ có thể liên kết với tài khoản chính thức sau này.
            </Alert>

            {createError && (
              <Alert variant="danger" dismissible onClose={() => setCreateError('')} className="py-2 px-3 small mb-3" style={{ borderRadius: '12px' }}>
                <AlertTriangle className="me-2"  size="1em"/>
                {createError}
              </Alert>
            )}

            {duplicateMatches.length > 0 && !ignoreDuplicate && (
              <Alert variant="warning" className="mb-3 border-warning" style={{ borderRadius: '14px' }}>
                <div className="d-flex justify-content-between align-items-start">
                  <div>
                    <div className="fw-bold small mb-1">
                      <AlertTriangle className="me-1"  size="1em"/>
                      Phát hiện {duplicateMatches.length} hồ sơ có khả năng trùng lặp trong hệ thống:
                    </div>
                    {duplicateMatches.map((m) => (
                      <div key={m.id} className="small bg-white p-2 rounded-3 border mb-1 d-flex justify-content-between align-items-center" style={{ borderColor: 'rgba(15, 23, 42, 0.05)' }}>
                        <div>
                          <strong>{m.fullName}</strong> · <span className="font-monospace" style={{ color: '#1E60E6' }}>{m.patientCode || m.id}</span> · SĐT: {m.phoneNumber} · CCCD: {m.identityNumber || '—'}
                        </div>
                        <Button
                          variant="outline-primary"
                          size="sm"
                          style={{ borderRadius: '9999px', borderColor: '#1E60E6', color: '#1E60E6' }}
                          onClick={() => {
                            setShowCreateModal(false);
                            handleViewPatient(m);
                          }}
                        >
                          Dùng hồ sơ này
                        </Button>
                      </div>
                    ))}
                  </div>
                  <Button variant="link" size="sm" className="text-muted p-0 ms-2" onClick={() => setIgnoreDuplicate(true)}>
                    Bỏ qua
                  </Button>
                </div>
              </Alert>
            )}

            <h6 className="fw-bold border-bottom pb-2 mb-3" style={{ color: '#1E60E6', borderColor: 'rgba(30, 96, 230, 0.2)' }}>1. Thông Tin Định Danh Cơ Bản</h6>
            <Row className="g-3 mb-3">
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Họ và tên bệnh nhân <span className="text-danger">*</span></Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="VD: Hoàng Văn Kiên"
                    required
                    value={guestForm.fullName}
                    onChange={(e) => handleGuestFieldChange('fullName', e.target.value)}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Số CCCD / CMND (9–12 chữ số)</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="VD: 079192000456"
                    maxLength={12}
                    value={guestForm.identityNumber}
                    onChange={(e) => handleGuestFieldChange('identityNumber', e.target.value)}
                  />
                </Form.Group>
              </Col>
              <Col md={4}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Ngày sinh <span className="text-danger">*</span></Form.Label>
                  <Form.Control
                    type="date"
                    required
                    min="1900-01-01"
                    max={new Date(new Date().getFullYear() - 18, new Date().getMonth(), new Date().getDate()).toLocaleDateString('en-CA')}
                    value={guestForm.dateOfBirth}
                    onChange={(e) => handleGuestFieldChange('dateOfBirth', e.target.value)}
                  />
                </Form.Group>
              </Col>
              <Col md={4}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Giới tính <span className="text-danger">*</span></Form.Label>
                  <Form.Select
                    value={guestForm.gender}
                    onChange={(e) => handleGuestFieldChange('gender', e.target.value)}
                  >
                    <option value="Male">Nam</option>
                    <option value="Female">Nữ</option>
                    <option value="Other">Khác</option>
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col md={4}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Nhóm máu (ABO/Rh)</Form.Label>
                  <Form.Select
                    value={guestForm.bloodType}
                    onChange={(e) => handleGuestFieldChange('bloodType', e.target.value)}
                  >
                    <option value="Unknown">Chưa xác định</option>
                    <option value="O+">O+</option>
                    <option value="A+">A+</option>
                    <option value="B+">B+</option>
                    <option value="AB+">AB+</option>
                    <option value="O-">O-</option>
                    <option value="A-">A-</option>
                    <option value="B-">B-</option>
                    <option value="AB-">AB-</option>
                  </Form.Select>
                </Form.Group>
              </Col>
            </Row>

            <h6 className="fw-bold border-bottom pb-2 mb-3" style={{ color: '#1E60E6', borderColor: 'rgba(30, 96, 230, 0.2)' }}>2. Thông Tin Liên Hệ & Khẩn Cấp</h6>
            <Row className="g-3 mb-3">
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Số điện thoại <span className="text-danger">*</span></Form.Label>
                  <Form.Control
                    type="tel"
                    placeholder="VD: 0901234567"
                    required
                    value={guestForm.phoneNumber}
                    onChange={(e) => handleGuestFieldChange('phoneNumber', e.target.value)}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Email nhận kết quả (Tùy chọn)</Form.Label>
                  <Form.Control
                    type="email"
                    placeholder="patient@example.com"
                    value={guestForm.email}
                    onChange={(e) => handleGuestFieldChange('email', e.target.value)}
                  />
                </Form.Group>
              </Col>
              <Col xs={12}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Địa chỉ hiện tại</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố..."
                    value={guestForm.address}
                    onChange={(e) => handleGuestFieldChange('address', e.target.value)}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Người liên hệ khẩn cấp</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="Họ tên & quan hệ (VD: Hoàng Thị Thúy - Vợ)"
                    value={guestForm.emergencyContactName}
                    onChange={(e) => handleGuestFieldChange('emergencyContactName', e.target.value)}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">SĐT liên hệ khẩn cấp</Form.Label>
                  <Form.Control
                    type="tel"
                    placeholder="VD: 0908777123"
                    value={guestForm.emergencyContactPhone}
                    onChange={(e) => handleGuestFieldChange('emergencyContactPhone', e.target.value)}
                  />
                </Form.Group>
              </Col>
            </Row>

            <h6 className="fw-bold border-bottom pb-2 mb-3" style={{ color: '#1E60E6', borderColor: 'rgba(30, 96, 230, 0.2)' }}>3. Chỉ Số Sinh Hiệu & Tiền Sử Y Khoa (Tùy Chọn)</h6>
            <Row className="g-2 mb-3">
              <Col xs={6} md={2}>
                <Form.Label className="small">Chiều cao (cm)</Form.Label>
                <Form.Control
                  type="number"
                  step="0.1"
                  min="20"
                  max="260"
                  placeholder="170"
                  value={guestForm.heightCm}
                  onChange={(e) => handleGuestFieldChange('heightCm', e.target.value)}
                />
              </Col>
              <Col xs={6} md={2}>
                <Form.Label className="small">Cân nặng (kg)</Form.Label>
                <Form.Control
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="400"
                  placeholder="65"
                  value={guestForm.weightKg}
                  onChange={(e) => handleGuestFieldChange('weightKg', e.target.value)}
                />
              </Col>
              <Col xs={6} md={2}>
                <Form.Label className="small">Huyết áp</Form.Label>
                <Form.Control
                  type="text"
                  placeholder="120/80"
                  value={guestForm.bloodPressure}
                  onChange={(e) => handleGuestFieldChange('bloodPressure', e.target.value)}
                />
              </Col>
              <Col xs={6} md={2}>
                <Form.Label className="small">Nhịp tim (bpm)</Form.Label>
                <Form.Control
                  type="number"
                  min="20"
                  max="260"
                  placeholder="75"
                  value={guestForm.heartRateBpm}
                  onChange={(e) => handleGuestFieldChange('heartRateBpm', e.target.value)}
                />
              </Col>
              <Col xs={6} md={2}>
                <Form.Label className="small">Nhiệt độ (°C)</Form.Label>
                <Form.Control
                  type="number"
                  step="0.1"
                  min="30"
                  max="45"
                  placeholder="36.8"
                  value={guestForm.temperatureC}
                  onChange={(e) => handleGuestFieldChange('temperatureC', e.target.value)}
                />
              </Col>
              <Col xs={6} md={2}>
                <Form.Label className="small">SpO2 (%)</Form.Label>
                <Form.Control
                  type="number"
                  min="50"
                  max="100"
                  placeholder="98"
                  value={guestForm.spo2Percent}
                  onChange={(e) => handleGuestFieldChange('spo2Percent', e.target.value)}
                />
              </Col>
            </Row>

            <Row className="g-3">
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Tiền sử dị ứng (Cách nhau bằng dấu phẩy)</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="VD: Penicillin, Hải sản, Latex..."
                    value={guestForm.allergiesText}
                    onChange={(e) => handleGuestFieldChange('allergiesText', e.target.value)}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label className="small fw-semibold">Ghi chú bệnh sử / Thuốc đang dùng</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="VD: Đái tháo đường tuýp 2, đang dùng Metformin..."
                    value={guestForm.medicalHistory}
                    onChange={(e) => handleGuestFieldChange('medicalHistory', e.target.value)}
                  />
                </Form.Group>
              </Col>
            </Row>
          </Modal.Body>

          <Modal.Footer style={{ backgroundColor: '#F8FAFC', borderTop: '1px solid rgba(15, 23, 42, 0.05)' }}>
            <Button variant="outline-secondary" onClick={() => setShowCreateModal(false)} disabled={createLoading} style={{ borderRadius: '9999px', borderColor: 'rgba(15, 23, 42, 0.05)' }}>
              Hủy bỏ
            </Button>
            <Button type="submit" disabled={createLoading} style={{ backgroundColor: '#1E60E6', borderColor: '#1E60E6', borderRadius: '9999px' }}>
              {createLoading ? (
                <><Spinner animation="border" size="sm" className="me-2" /> Đang lưu hồ sơ...</>
              ) : (
                <><UserPlus className="me-1"  size="1em"/> Lưu Hồ Sơ Khách Vãng Lai</>
              )}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      <Modal
        show={showViewModal && !showTrackingModal}
        onHide={() => setShowViewModal(false)}
        centered
        size="xl"
        contentClassName="border-0 shadow rounded-4 overflow-hidden"
      >
        <Modal.Header closeButton className="bg-white border-bottom py-3 px-4">
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2 mb-0">
            <IdCard size={18} className="text-primary" />
            <span>Hồ sơ chi tiết bệnh nhân</span>
            {selectedPatient && (
              <span className="badge bg-light text-primary border font-monospace ms-1">
                {selectedPatient.patientCode || selectedPatient.id}
              </span>
            )}
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="p-4 bg-white" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
          {detailError && (
            <Alert variant="danger" className="mb-3 rounded-3 py-2 small d-flex align-items-center gap-2">
              <AlertTriangle size={16} className="flex-shrink-0" />
              <span>{detailError}</span>
            </Alert>
          )}

          {detailLoading && !selectedPatient ? (
            <div className="text-center py-5">
              <Spinner animation="border" variant="primary" />
              <div className="mt-2 text-muted small">Đang tải hồ sơ bệnh nhân...</div>
            </div>
          ) : selectedPatient ? (
            <>
              <div className="p-3 rounded-4 border bg-light mb-3">
                <Row className="align-items-center g-3">
                  <Col xs={12} lg={6}>
                    <div className="d-flex align-items-center gap-3">
                      <div
                        className="rounded-circle d-flex align-items-center justify-content-center fw-bold fs-5 flex-shrink-0 bg-primary-subtle text-primary border border-primary-subtle"
                        style={{ width: 52, height: 52 }}
                      >
                        {selectedPatient.fullName ? selectedPatient.fullName.trim().split(' ').slice(-1)[0][0]?.toUpperCase() : 'P'}
                      </div>
                      <div className="min-w-0">
                        <div className="d-flex flex-wrap align-items-center gap-2">
                          <h5 className="fw-bold mb-0 text-dark">{selectedPatient.fullName}</h5>
                          {selectedPatient.isGuest ? (
                            <span className="badge bg-warning-subtle text-dark border border-warning rounded-pill px-2 py-1">
                              Khách vãng lai
                            </span>
                          ) : (
                            <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2 py-1">
                              Thành viên chính thức
                            </span>
                          )}
                        </div>
                        <div className="small text-muted mt-1">
                          {formatGenderLabel(selectedPatient.gender)} · {formatDobAndAge(selectedPatient.dateOfBirth, selectedPatient.age)}
                        </div>
                        <div className="d-flex flex-wrap gap-2 mt-2">
                          <span className="badge bg-white text-danger border border-danger-subtle rounded-pill px-2 py-1">
                            <Droplet size={12} className="me-1" /> Nhóm máu: {formatBloodType(selectedPatient.bloodType)}
                          </span>
                          {selectedPatient.allergies?.length > 0 ? (
                            <span className="badge bg-warning-subtle text-dark border border-warning rounded-pill px-2 py-1">
                              <AlertTriangle size={12} className="me-1 text-warning" />
                              Dị ứng: {selectedPatient.allergies.join(', ')}
                            </span>
                          ) : (
                            <span className="badge bg-white text-muted border rounded-pill px-2 py-1">
                              Không ghi nhận dị ứng
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </Col>

                  <Col xs={12} lg={6}>
                    <Row className="g-2 small">
                      <Col xs={6}>
                        <div className="bg-white rounded-3 border p-2">
                          <div className="text-muted" style={{ fontSize: '11.5px' }}>Số điện thoại</div>
                          <div className="fw-semibold text-dark font-monospace">{selectedPatient.phoneNumber || '—'}</div>
                        </div>
                      </Col>
                      <Col xs={6}>
                        <div className="bg-white rounded-3 border p-2">
                          <div className="text-muted" style={{ fontSize: '11.5px' }}>CCCD / Định danh</div>
                          <div className="fw-semibold text-dark font-monospace">{selectedPatient.identityNumber || '—'}</div>
                        </div>
                      </Col>
                      <Col xs={6}>
                        <div className="bg-white rounded-3 border p-2">
                          <div className="text-muted" style={{ fontSize: '11.5px' }}>Email</div>
                          <div className="fw-semibold text-dark text-truncate">{selectedPatient.email || '—'}</div>
                        </div>
                      </Col>
                      <Col xs={6}>
                        <div className="bg-white rounded-3 border p-2">
                          <div className="text-muted" style={{ fontSize: '11.5px' }}>Ngày lập hồ sơ</div>
                          <div className="fw-semibold text-dark">{formatDate(selectedPatient.createdAt)}</div>
                        </div>
                      </Col>
                    </Row>
                  </Col>
                </Row>
              </div>

              <div className="d-flex flex-wrap gap-2 mb-3">
                <button
                  type="button"
                  onClick={() => setActiveDetailTab('summary')}
                  className={`btn btn-sm rounded-pill px-3 d-inline-flex align-items-center gap-2 ${
                    activeDetailTab === 'summary' ? 'btn-primary fw-semibold' : 'btn-light border text-dark'
                  }`}
                >
                  <HeartPulse size={15} /> Thông tin &amp; Sinh hiệu
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDetailTab('appointments')}
                  className={`btn btn-sm rounded-pill px-3 d-inline-flex align-items-center gap-2 ${
                    activeDetailTab === 'appointments' ? 'btn-primary fw-semibold' : 'btn-light border text-dark'
                  }`}
                >
                  <CalendarCheck size={15} /> Lịch hẹn &amp; Phiếu XN ({selectedPatient.recentAppointments?.length || 0})
                </button>
                {canViewClinicalRecords && (
                  <button
                    type="button"
                    onClick={() => setActiveDetailTab('records')}
                    className={`btn btn-sm rounded-pill px-3 d-inline-flex align-items-center gap-2 ${
                      activeDetailTab === 'records' ? 'btn-primary fw-semibold' : 'btn-light border text-dark'
                    }`}
                  >
                    <FileText size={15} /> Bệnh án &amp; Ghi chú ({selectedPatient.recentMedicalRecords?.length || 0})
                  </button>
                )}
              </div>

              {activeDetailTab === 'summary' && (
                <Row className="g-3">
                  <Col md={6}>
                    <Card className="border rounded-4 h-100 shadow-none">
                      <Card.Header className="bg-light border-bottom fw-bold small py-2 px-3">
                        Thông tin hành chính &amp; Liên hệ
                      </Card.Header>
                      <Card.Body className="small p-3">
                        <Row className="gy-2">
                          <Col xs={5} className="text-muted">Họ và tên</Col>
                          <Col xs={7} className="fw-semibold text-dark">{selectedPatient.fullName}</Col>

                          <Col xs={5} className="text-muted">Mã bệnh nhân</Col>
                          <Col xs={7} className="font-monospace text-primary fw-semibold">{selectedPatient.patientCode || selectedPatient.id}</Col>

                          <Col xs={5} className="text-muted">Ngày sinh / Tuổi</Col>
                          <Col xs={7}>{formatDobAndAge(selectedPatient.dateOfBirth, selectedPatient.age)}</Col>

                          <Col xs={5} className="text-muted">Giới tính</Col>
                          <Col xs={7}>{formatGenderLabel(selectedPatient.gender)}</Col>

                          <Col xs={5} className="text-muted">Số CCCD / CMND</Col>
                          <Col xs={7} className="font-monospace">{selectedPatient.identityNumber || 'Chưa cập nhật'}</Col>

                          <Col xs={5} className="text-muted">Số điện thoại</Col>
                          <Col xs={7} className="font-monospace">{selectedPatient.phoneNumber || '—'}</Col>

                          <Col xs={5} className="text-muted">Địa chỉ</Col>
                          <Col xs={7}>{selectedPatient.address || 'Chưa cập nhật'}</Col>

                          <Col xs={5} className="text-muted">Liên hệ khẩn cấp</Col>
                          <Col xs={7}>
                            {selectedPatient.emergencyContactName || '—'}
                            {selectedPatient.emergencyContactPhone ? ` (${selectedPatient.emergencyContactPhone})` : ''}
                          </Col>
                        </Row>
                      </Card.Body>
                    </Card>
                  </Col>

                  <Col md={6}>
                    <Card className="border rounded-4 h-100 shadow-none">
                      <Card.Header className="bg-light border-bottom fw-bold small py-2 px-3">
                        Chỉ số sinh hiệu &amp; Tiền sử y khoa
                      </Card.Header>
                      <Card.Body className="small p-3">
                        <Row className="g-2 mb-3 text-center">
                          <Col xs={4}>
                            <div className="p-2 bg-light rounded-3 border">
                              <div className="text-muted" style={{ fontSize: '11px' }}>Chiều cao / Cân nặng</div>
                              <div className="fw-bold text-dark mt-1">
                                {selectedPatient.vitals?.heightCm || '—'} cm · {selectedPatient.vitals?.weightKg || '—'} kg
                              </div>
                            </div>
                          </Col>
                          <Col xs={4}>
                            <div className="p-2 bg-light rounded-3 border">
                              <div className="text-muted" style={{ fontSize: '11px' }}>Huyết áp / Nhịp tim</div>
                              <div className="fw-bold text-primary mt-1">
                                {selectedPatient.vitals?.bloodPressure || '—'} · {selectedPatient.vitals?.heartRateBpm || '—'} bpm
                              </div>
                            </div>
                          </Col>
                          <Col xs={4}>
                            <div className="p-2 bg-light rounded-3 border">
                              <div className="text-muted" style={{ fontSize: '11px' }}>Nhiệt độ / SpO2</div>
                              <div className="fw-bold text-success mt-1">
                                {selectedPatient.vitals?.temperatureC || '—'} °C · {selectedPatient.vitals?.spo2Percent || '—'}%
                              </div>
                            </div>
                          </Col>
                        </Row>

                        <div className="mb-2">
                          <div className="text-muted fw-semibold mb-1">Tiền sử dị ứng</div>
                          <div className="p-2 bg-light rounded-3 border text-dark">
                            {selectedPatient.allergies?.length > 0
                              ? selectedPatient.allergies.join(', ')
                              : 'Không ghi nhận tiền sử dị ứng.'}
                          </div>
                        </div>

                        <div>
                          <div className="text-muted fw-semibold mb-1">Bệnh sử &amp; Ghi chú y khoa</div>
                          <div className="p-2 bg-light rounded-3 border text-dark">
                            {selectedPatient.medicalHistory || 'Không có ghi chú bệnh lý nền.'}
                          </div>
                        </div>
                      </Card.Body>
                    </Card>
                  </Col>
                </Row>
              )}

              {activeDetailTab === 'appointments' && (
                <>
                  <div className="table-responsive border rounded-4 overflow-hidden">
                    <Table hover size="sm" className="align-middle mb-0 small">
                      <thead className="table-light">
                        <tr>
                          <th className="ps-3 py-2">Mã lịch hẹn</th>
                          <th className="py-2">Ngày hẹn</th>
                          <th className="py-2">Khung giờ</th>
                          <th className="py-2">Gói xét nghiệm / Dịch vụ</th>
                          <th className="py-2">Trạng thái</th>
                          <th className="py-2">Thanh toán</th>
                          <th className="text-end py-2">Tổng tiền</th>
                          <th className="text-end pe-3 py-2">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {!selectedPatient.recentAppointments || selectedPatient.recentAppointments.length === 0 ? (
                          <tr>
                            <td colSpan="8" className="text-center py-4 text-muted">
                              Chưa có lịch sử đặt lịch xét nghiệm cho bệnh nhân này.
                            </td>
                          </tr>
                        ) : (
                          selectedPatient.recentAppointments.map((apt, idx) => {
                            const aptId = apt.appointmentId || apt.id;
                            const isPaid = String(apt.paymentStatus || '').toLowerCase() === 'paid';
                            const isSelected = selectedAppointment && (selectedAppointment.appointmentId || selectedAppointment.id) === aptId;
                            return (
                              <tr key={aptId || idx} className={isSelected ? 'table-primary bg-opacity-25' : ''}>
                                <td className="ps-3 font-monospace fw-bold text-primary">{aptId}</td>
                                <td>{formatDate(apt.appointmentDate)}</td>
                                <td className="font-monospace text-muted">{apt.timeSlot || apt.type || '—'}</td>
                                <td className="fw-semibold text-dark">
                                  {apt.servicePackageName ||
                                    (Array.isArray(apt.testPackages) && apt.testPackages.length > 0
                                      ? apt.testPackages.join(', ')
                                      : 'Xét nghiệm lâm sàng')}
                                </td>
                                <td>
                                  <span className={`badge rounded-pill px-2 py-1 ${getAppointmentStatusClass(apt.status)}`}>
                                    {formatAppointmentStatusVi(apt.status)}
                                  </span>
                                </td>
                                <td>
                                  <span
                                    className={`badge rounded-pill px-2 py-1 ${
                                      isPaid
                                        ? 'bg-success-subtle text-success border border-success-subtle'
                                        : 'bg-secondary-subtle text-secondary'
                                    }`}
                                  >
                                    {formatPaymentStatusVi(apt.paymentStatus)}
                                  </span>
                                </td>
                                <td className="text-end font-monospace fw-semibold">
                                  {apt.totalAmount != null ? `${Number(apt.totalAmount).toLocaleString('vi-VN')} ₫` : '—'}
                                </td>
                                <td className="text-end pe-3">
                                  {isPaid ? (
                                    <button
                                      type="button"
                                      className={`btn btn-sm rounded-pill px-2 py-1 d-inline-flex align-items-center gap-1 ${
                                        isSelected ? 'btn-primary' : 'btn-outline-primary'
                                      }`}
                                      onClick={() => setSelectedAppointment(isSelected ? null : apt)}
                                    >
                                      <Eye size={13} /> {isSelected ? 'Đang xem' : 'Xem chi tiết'}
                                    </button>
                                  ) : (
                                    <span className="text-muted" title="Chỉ xem chi tiết sau khi thanh toán thành công">
                                      —
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </Table>
                  </div>

                  {selectedAppointment && (() => {
                    const aptId = selectedAppointment.appointmentId || selectedAppointment.id;
                    const linkedRecord = canViewClinicalRecords
                      ? (selectedPatient.recentMedicalRecords || []).find(
                          (r) => String(r.appointmentId || '').toLowerCase() === String(aptId || '').toLowerCase()
                        )
                      : null;
                    const pkgList = Array.isArray(selectedAppointment.testPackages) && selectedAppointment.testPackages.length > 0
                      ? selectedAppointment.testPackages
                      : [selectedAppointment.servicePackageName || 'Xét nghiệm lâm sàng'];

                    return (
                      <div className="mt-3 p-3 rounded-4 border bg-light">
                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 mb-3 border-bottom">
                          <div className="d-flex align-items-center gap-2">
                            <CalendarCheck size={16} className="text-primary" />
                            <strong className="small text-dark">
                              Chi tiết lịch hẹn &amp; dịch vụ đã thanh toán — <span className="font-monospace text-primary">{aptId}</span>
                            </strong>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm btn-light border rounded-pill px-2 py-0 d-inline-flex align-items-center gap-1"
                            onClick={() => setSelectedAppointment(null)}
                          >
                            <LucideX size={13} /> Đóng
                          </button>
                        </div>

                        <Row className="g-2 small mb-3">
                          <Col xs={6} md={3}>
                            <div className="bg-white border rounded-3 p-2 h-100">
                              <div className="text-muted" style={{ fontSize: '11.5px' }}>Ngày &amp; khung giờ</div>
                              <div className="fw-semibold text-dark mt-1">
                                {formatDate(selectedAppointment.appointmentDate)} · {selectedAppointment.timeSlot || '—'}
                              </div>
                            </div>
                          </Col>
                          <Col xs={6} md={3}>
                            <div className="bg-white border rounded-3 p-2 h-100">
                              <div className="text-muted" style={{ fontSize: '11.5px' }}>Trạng thái quy trình</div>
                              <div className="mt-1">
                                <span className={`badge rounded-pill px-2 py-1 ${getAppointmentStatusClass(selectedAppointment.status)}`}>
                                  {formatAppointmentStatusVi(selectedAppointment.status)}
                                </span>
                              </div>
                            </div>
                          </Col>
                          <Col xs={6} md={3}>
                            <div className="bg-white border rounded-3 p-2 h-100">
                              <div className="text-muted" style={{ fontSize: '11.5px' }}>Thanh toán</div>
                              <div className="mt-1">
                                <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2 py-1">
                                  Đã thanh toán
                                </span>
                              </div>
                            </div>
                          </Col>
                          <Col xs={6} md={3}>
                            <div className="bg-white border rounded-3 p-2 h-100">
                              <div className="text-muted" style={{ fontSize: '11.5px' }}>Tổng chi phí</div>
                              <div className="fw-bold font-monospace text-dark mt-1">
                                {selectedAppointment.totalAmount != null
                                  ? `${Number(selectedAppointment.totalAmount).toLocaleString('vi-VN')} ₫`
                                  : '—'}
                              </div>
                            </div>
                          </Col>
                        </Row>

                        <div className="bg-white border rounded-3 p-2 px-3 small mb-3">
                          <div className="text-muted fw-semibold mb-2">Gói xét nghiệm / Dịch vụ đã đăng ký</div>
                          <div className="d-flex flex-wrap gap-2">
                            {pkgList.map((pkg, i) => (
                              <span key={i} className="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-3 py-1">
                                {pkg}
                              </span>
                            ))}
                          </div>
                        </div>

                        {linkedRecord && (
                          <div className="bg-white border border-primary-subtle rounded-3 p-2 px-3 small mb-3">
                            <div className="fw-semibold text-primary mb-1">
                              Tóm tắt lâm sàng liên kết
                            </div>
                            <div><strong>Bác sĩ:</strong> {linkedRecord.doctorName || '—'}</div>
                            <div><strong>Chẩn đoán:</strong> {linkedRecord.diagnosis || linkedRecord.symptoms || '—'}</div>
                            {linkedRecord.recommendations && (
                              <div className="text-muted mt-1"><strong>Khuyến nghị:</strong> {linkedRecord.recommendations}</div>
                            )}
                          </div>
                        )}

                        <div className="d-flex justify-content-end pt-2 border-top">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary rounded-pill px-3 d-inline-flex align-items-center gap-1"
                            onClick={() => handleOpenTrackingModal(aptId)}
                          >
                            <TestTube2 size={14} /> Theo dõi tiến độ mẫu
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}

              {canViewClinicalRecords && activeDetailTab === 'records' && (
                <div className="table-responsive border rounded-4 overflow-hidden">
                  <Table hover size="sm" className="align-middle mb-0 small">
                    <thead className="table-light">
                      <tr>
                        <th className="ps-3 py-2">Mã bệnh án</th>
                        <th className="py-2">Ngày khám</th>
                        <th className="py-2">Bác sĩ phụ trách</th>
                        <th className="py-2">Chẩn đoán lâm sàng</th>
                        <th className="pe-3 py-2">Ghi chú &amp; Khuyến nghị</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!selectedPatient.recentMedicalRecords || selectedPatient.recentMedicalRecords.length === 0 ? (
                        <tr>
                          <td colSpan="5" className="text-center py-4 text-muted">
                            Chưa có hồ sơ bệnh án hoặc nhận định bác sĩ nào được lưu.
                          </td>
                        </tr>
                      ) : (
                        selectedPatient.recentMedicalRecords.map((rec, idx) => (
                          <tr key={rec.recordId || rec.id || idx}>
                            <td className="ps-3 font-monospace fw-bold text-primary">{rec.recordId || rec.id}</td>
                            <td className="text-muted">{formatDateTime(rec.visitDate || rec.createdAt)}</td>
                            <td className="fw-semibold text-dark">{rec.doctorName || rec.doctorId || 'Bác sĩ chuyên khoa'}</td>
                            <td className="fw-semibold text-dark">{rec.diagnosis || rec.symptoms || '—'}</td>
                            <td className="pe-3 text-muted">
                              <div>{rec.clinicalNotes || rec.doctorNotes || '—'}</div>
                              {rec.recommendations && (
                                <div className="text-primary mt-1"><strong>Khuyến nghị:</strong> {rec.recommendations}</div>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </Table>
                </div>
              )}
            </>
          ) : null}
        </Modal.Body>

        <Modal.Footer className="bg-white border-top py-2 px-4">
          <Button variant="light" className="border rounded-pill px-4 btn-sm fw-semibold" onClick={() => setShowViewModal(false)}>
            Đóng
          </Button>
        </Modal.Footer>
      </Modal>

      <Modal
        show={showTrackingModal}
        onHide={() => setShowTrackingModal(false)}
        centered
        size="lg"
        contentClassName="border-0 shadow rounded-4 overflow-hidden"
      >
        <Modal.Header closeButton className="bg-white border-bottom py-3 px-4">
          <Modal.Title className="h6 fw-bold text-dark d-flex align-items-center gap-2 mb-0">
            <TestTube2 size={18} className="text-primary" />
            <span>Theo dõi tiến độ mẫu xét nghiệm</span>
            {trackingLookupId && (
              <span className="badge bg-light text-primary border font-monospace ms-1">
                {trackingData?.orderNumber || trackingLookupId}
              </span>
            )}
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="p-4 bg-white" style={{ maxHeight: '76vh', overflowY: 'auto' }}>
          {trackingLoading ? (
            <div className="text-center py-5">
              <Spinner animation="border" variant="primary" />
              <div className="mt-2 text-muted small">Đang tra cứu tiến độ mẫu xét nghiệm...</div>
            </div>
          ) : trackingError ? (
            <Alert variant="warning" className="mb-0 rounded-3 py-3 small d-flex align-items-center gap-2">
              <AlertTriangle size={16} className="flex-shrink-0" />
              <span>{trackingError}</span>
            </Alert>
          ) : trackingData ? (() => {
            const stepNum = Math.min(6, Math.max(1, Number(trackingData.currentStepNumber || 1)));
            const progressPct = trackingData.isCompleted ? 100 : Math.round((stepNum / 6) * 100);
            const isUrgent = trackingData.priority === 'Stat' || trackingData.priority === 'Urgent';
            const overallStatus = trackingData.isRejected
              ? { label: 'Mẫu bị từ chối', cls: 'bg-danger-subtle text-danger border border-danger-subtle' }
              : trackingData.isRerunRequested
                ? { label: 'Đang chạy lại', cls: 'bg-warning-subtle text-dark border border-warning' }
                : trackingData.isCompleted
                  ? { label: 'Đã có kết quả', cls: 'bg-success-subtle text-success border border-success-subtle' }
                  : { label: 'Đang xử lý', cls: 'bg-primary-subtle text-primary border border-primary-subtle' };

            return (
              <>
                <div className="p-3 rounded-4 border bg-light mb-3">
                  <Row className="g-3 align-items-center">
                    <Col xs={12} md={6}>
                      <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                        <span className="fw-bold font-monospace text-primary">
                          {trackingData.orderNumber || trackingLookupId}
                        </span>
                        <span className={`badge rounded-pill px-2 py-1 ${overallStatus.cls}`}>
                          {overallStatus.label}
                        </span>
                        {isUrgent && (
                          <span className="badge bg-danger-subtle text-danger border border-danger-subtle rounded-pill px-2 py-1">
                            Cấp cứu (STAT)
                          </span>
                        )}
                      </div>
                      {trackingData.barcode && trackingData.barcode !== trackingData.orderNumber && (
                        <div className="small text-muted">
                          Mã mẫu (Barcode): <span className="font-monospace fw-semibold text-dark">{trackingData.barcode}</span>
                        </div>
                      )}
                      <div className="small text-muted mt-1">
                        Bệnh nhân: <span className="fw-semibold text-dark">{trackingData.patientName || selectedPatient?.fullName || '—'}</span>
                      </div>
                    </Col>

                    <Col xs={12} md={6}>
                      <div className="d-flex justify-content-between align-items-center small mb-1">
                        <span className="fw-semibold text-dark">Chặng {stepNum}/6: {trackingData.currentStepName || 'Đang xử lý'}</span>
                        <span className="font-monospace fw-bold text-primary">{progressPct}%</span>
                      </div>
                      <div className="progress" style={{ height: '7px' }}>
                        <div
                          className={`progress-bar ${trackingData.isRejected ? 'bg-danger' : trackingData.isCompleted ? 'bg-success' : 'bg-primary'}`}
                          role="progressbar"
                          style={{ width: `${progressPct}%` }}
                          aria-valuenow={progressPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        />
                      </div>
                      <div className="d-flex flex-wrap justify-content-between gap-2 text-muted mt-2" style={{ fontSize: '12px' }}>
                        <span>Tiếp nhận: <strong className="text-dark">{formatDateTime(trackingData.orderedAt)}</strong></span>
                        <span>Dự kiến: <strong className="text-primary">{formatDateTime(trackingData.estimatedCompletionTime)}</strong></span>
                      </div>
                    </Col>
                  </Row>
                </div>

                {trackingData.isRejected && (
                  <Alert variant="danger" className="py-2 px-3 small rounded-3 mb-3 d-flex align-items-center gap-2">
                    <XCircle size={15} className="flex-shrink-0" />
                    <span><strong>Mẫu bị từ chối:</strong> {trackingData.rejectionReason || 'Không đạt tiêu chuẩn tiếp nhận.'}</span>
                  </Alert>
                )}

                {trackingData.isRerunRequested && (
                  <Alert variant="warning" className="py-2 px-3 small rounded-3 mb-3 d-flex align-items-center gap-2">
                    <AlertTriangle size={15} className="flex-shrink-0" />
                    <span><strong>Yêu cầu kiểm tra lại:</strong> {trackingData.rerunReason || 'Đang thực hiện chạy lại mẫu.'}</span>
                  </Alert>
                )}

                {Array.isArray(trackingData.testPackageNames) && trackingData.testPackageNames.length > 0 && (
                  <div className="mb-3">
                    <div className="small text-muted fw-semibold mb-2">Gói xét nghiệm thực hiện</div>
                    <div className="d-flex flex-wrap gap-2">
                      {trackingData.testPackageNames.map((pkg, idx) => (
                        <span key={idx} className="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-3 py-1">
                          {pkg}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="small text-muted fw-semibold mb-2">Tiến trình xử lý mẫu (6 chặng)</div>
                <Row className="g-2">
                  {(trackingData.steps || []).map((step) => {
                    const meta = getTrackingStepMeta(step.status);
                    return (
                      <Col xs={12} md={6} key={step.stepNumber}>
                        <div className={`p-3 rounded-3 h-100 ${meta.cardClass}`}>
                          <div className="d-flex align-items-start justify-content-between gap-2 mb-1">
                            <div>
                              <div className="text-muted fw-semibold" style={{ fontSize: '11px' }}>Chặng #{step.stepNumber}</div>
                              <div className="fw-bold text-dark small">{step.title}</div>
                            </div>
                            <span className={`badge rounded-pill px-2 py-1 flex-shrink-0 ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                          </div>
                          {step.description && (
                            <div className="text-muted mb-2" style={{ fontSize: '12px' }}>{step.description}</div>
                          )}
                          <div className="d-flex flex-column gap-1 text-muted" style={{ fontSize: '11.5px' }}>
                            <div className="d-flex align-items-center gap-1">
                              <Clock size={12} className="flex-shrink-0" />
                              <span>{formatDateTime(step.timestamp)}</span>
                            </div>
                            {step.handlerName && (
                              <div className="d-flex align-items-center gap-1">
                                <Stethoscope size={12} className="text-primary flex-shrink-0" />
                                <span>{step.handlerName}</span>
                              </div>
                            )}
                            {step.department && (
                              <div className="d-flex align-items-center gap-1">
                                <Hospital size={12} className="flex-shrink-0" />
                                <span>{step.department}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </Col>
                    );
                  })}
                </Row>
              </>
            );
          })() : null}
        </Modal.Body>

        <Modal.Footer className="bg-white border-top py-2 px-4 d-flex justify-content-between">
          <Button
            variant="outline-primary"
            size="sm"
            className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
            disabled={trackingLoading || !trackingLookupId}
            onClick={() => handleOpenTrackingModal(trackingLookupId)}
          >
            <RefreshCw size={13} /> Tải lại
          </Button>
          <Button
            variant="light"
            size="sm"
            className="border rounded-pill px-4 fw-semibold"
            onClick={() => setShowTrackingModal(false)}
          >
            Quay lại hồ sơ
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}

export { CheckInPage };
