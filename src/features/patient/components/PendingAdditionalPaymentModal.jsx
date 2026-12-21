import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Modal, Button, Spinner } from 'react-bootstrap';
import { QrCode, CheckCircle2, Copy, Check, Stethoscope, Clock, CreditCard } from 'lucide-react';
import api from '../../../config/api';
import { getStoredUser } from '../../../constants/roles';

function formatVnd(value) {
  return `${new Intl.NumberFormat('vi-VN').format(Number(value) || 0)} đ`;
}

function buildFallbackVietQrUrl(checkout) {
  if (!checkout?.accountNumber || !checkout?.bankCode) return '';
  const bank = encodeURIComponent(String(checkout.bankCode).trim());
  const acc = encodeURIComponent(String(checkout.accountNumber).trim());
  const amount = Math.round(Number(checkout.amount) || 0);
  const des = encodeURIComponent(String(checkout.transferContent || '').trim());
  const name = encodeURIComponent(String(checkout.accountName || '').trim());
  return `https://img.vietqr.io/image/${bank}-${acc}-compact2.png?amount=${amount}&addInfo=${des}&accountName=${name}`;
}

function isPatientUser(user) {
  if (!user) return false;
  const roleId = Number(user.roleId ?? user.RoleId ?? 0);
  const roleName = String(user.role ?? user.roleName ?? user.Role ?? '').trim().toLowerCase();
  return roleId === 5 || roleName === 'patient';
}

export default function PendingAdditionalPaymentModal() {
  const location = useLocation();
  const navigate = useNavigate();
  const [pendingOrders, setPendingOrders] = useState([]);
  const [activeOrder, setActiveOrder] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [paidState, setPaidState] = useState(null);
  const [copiedField, setCopiedField] = useState('');
  const dismissedRef = useRef(new Set());
  const pollStatusRef = useRef(null);

  const isOnCheckoutPage = location.pathname.startsWith('/payments/checkout');

  const loadPending = useCallback(async () => {
    const user = getStoredUser();
    if (!isPatientUser(user)) return;
    try {
      const res = await api.get('/payments/sepay/pending-orders');
      const list = Array.isArray(res?.data?.data) ? res.data.data : [];
      setPendingOrders(list);

      if (list.length === 0) {
        if (!paidState) {
          setActiveOrder(null);
          setShowModal(false);
        }
        return;
      }

      const first = list[0];
      setActiveOrder((prev) => {
        if (prev && list.some((o) => o.orderId === prev.orderId)) {
          return list.find((o) => o.orderId === prev.orderId) || first;
        }
        return first;
      });

      const dismissKey = `bms_addon_dismiss_${first.orderId}`;
      const wasDismissed = dismissedRef.current.has(first.orderId) || sessionStorage.getItem(dismissKey) === '1';
      if (!wasDismissed && !isOnCheckoutPage && !paidState) {
        setShowModal(true);
      }
    } catch {
    }
  }, [isOnCheckoutPage, paidState]);

  useEffect(() => {
    loadPending();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadPending();
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [loadPending]);

  useEffect(() => {
    const matchesTarget = (order, targetId, targetNumber) => {
      if (!order) return false;
      const oid = String(order.orderId || '').trim().toLowerCase();
      const onum = String(order.orderNumber || '').trim().toLowerCase();
      const tid = String(targetId || '').trim().toLowerCase();
      const tnum = String(targetNumber || '').trim().toLowerCase();
      return Boolean(
        (tid && (oid === tid || onum === tid)) ||
        (tnum && (onum === tnum || oid === tnum))
      );
    };

    const openOrderModal = (target) => {
      if (!target) return;
      dismissedRef.current.delete(target.orderId);
      sessionStorage.removeItem(`bms_addon_dismiss_${target.orderId}`);
      setPaidState(null);
      setActiveOrder(target);
      setShowModal(true);
    };

    const handleOpenRequest = async (ev) => {
      const targetId = ev?.detail?.orderId || '';
      const targetNumber = ev?.detail?.orderNumber || '';
      const lookupKey = targetId || targetNumber;

      const existing = lookupKey
        ? pendingOrders.find((o) => matchesTarget(o, targetId, targetNumber))
        : pendingOrders[0];
      if (existing) {
        openOrderModal(existing);
        return;
      }

      try {
        const res = await api.get('/payments/sepay/pending-orders');
        const freshList = Array.isArray(res?.data?.data) ? res.data.data : [];
        setPendingOrders(freshList);
        const freshMatch = lookupKey
          ? freshList.find((o) => matchesTarget(o, targetId, targetNumber))
          : freshList[0];
        if (freshMatch) {
          openOrderModal(freshMatch);
          return;
        }
      } catch {
      }

      if (lookupKey) {
        try {
          const res = await api.get(`/payments/sepay/order-checkout/${encodeURIComponent(lookupKey)}`);
          const ck = res?.data?.data;
          if (ck && !ck.paid) {
            openOrderModal({
              orderId: ck.orderId || lookupKey,
              orderNumber: ck.orderNumber || targetNumber || lookupKey,
              appointmentId: ck.appointmentId,
              appointmentCode: ck.appointmentCode,
              doctorName: ck.doctorName,
              amount: ck.amount,
              items: ck.packageName ? [{ testCode: ck.orderNumber || 'ADDON', testName: ck.packageName, price: ck.amount }] : [],
              checkout: ck
            });
          }
        } catch {
        }
      }
    };

    window.addEventListener('bms:open-addon-payment', handleOpenRequest);
    return () => window.removeEventListener('bms:open-addon-payment', handleOpenRequest);
  }, [pendingOrders]);

  useEffect(() => {
    if (pollStatusRef.current) {
      clearInterval(pollStatusRef.current);
      pollStatusRef.current = null;
    }
    if (!showModal || !activeOrder?.orderId || paidState) return undefined;

    let cancelled = false;
    pollStatusRef.current = setInterval(async () => {
      try {
        const res = await api.get(`/payments/sepay/order-status/${encodeURIComponent(activeOrder.orderId)}`);
        if (cancelled) return;
        const st = res?.data?.data;
        if (st?.paid) {
          clearInterval(pollStatusRef.current);
          pollStatusRef.current = null;
          setPaidState({
            orderNumber: activeOrder.orderNumber,
            amount: activeOrder.amount,
            items: activeOrder.items || [],
            paidAt: st.paidAt || null
          });
          setPendingOrders((prev) => prev.filter((o) => o.orderId !== activeOrder.orderId));
          window.dispatchEvent(new CustomEvent('bms:addon-order-paid', { detail: { orderId: activeOrder.orderId, orderNumber: activeOrder.orderNumber } }));
        }
      } catch {
      }
    }, 3000);

    return () => {
      cancelled = true;
      if (pollStatusRef.current) {
        clearInterval(pollStatusRef.current);
        pollStatusRef.current = null;
      }
    };
  }, [showModal, activeOrder, paidState]);

  const handleCopy = async (key, text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
      setCopiedField(key);
      setTimeout(() => setCopiedField(''), 1800);
    } catch {
    }
  };

  const handleDismissTemp = () => {
    if (activeOrder?.orderId) {
      dismissedRef.current.add(activeOrder.orderId);
      sessionStorage.setItem(`bms_addon_dismiss_${activeOrder.orderId}`, '1');
    }
    setShowModal(false);
  };

  const handleCloseAfterPaid = () => {
    setPaidState(null);
    setShowModal(false);
    setActiveOrder(null);
    loadPending();
  };

  const checkout = activeOrder?.checkout;
  const showBanner = !showModal && !paidState && !isOnCheckoutPage && pendingOrders.length > 0;

  return (
    <>
      {showBanner && (
        <div
          style={{
            backgroundColor: '#FFFBEB',
            borderBottom: '1px solid #FDE68A',
            padding: '10px 16px',
            position: 'sticky',
            top: 0,
            zIndex: 1020
          }}
        >
          <div
            className="container d-flex align-items-center justify-content-between flex-wrap gap-2"
            style={{ maxWidth: 1240 }}
          >
            <div className="d-flex align-items-center gap-2" style={{ fontSize: '13px', color: '#92400E', fontWeight: 600 }}>
              <QrCode size={16} style={{ color: '#D97706', flexShrink: 0 }} />
              <span>
                Bác sĩ vừa chỉ định thêm xét nghiệm ({pendingOrders[0].orderNumber}) — cần thanh toán{' '}
                <strong className="font-monospace">{formatVnd(pendingOrders[0].amount)}</strong> để Phòng Lab tiếp nhận lấy mẫu.
              </span>
            </div>
            <Button
              size="sm"
              variant="warning"
              className="rounded-pill px-3 fw-bold"
              style={{ fontSize: '12px', color: '#78350F' }}
              onClick={() => {
                const target = pendingOrders[0];
                dismissedRef.current.delete(target.orderId);
                sessionStorage.removeItem(`bms_addon_dismiss_${target.orderId}`);
                setActiveOrder(target);
                setPaidState(null);
                setShowModal(true);
              }}
            >
              Mở mã QR thanh toán
            </Button>
          </div>
        </div>
      )}

      <Modal
        show={showModal && (Boolean(activeOrder) || Boolean(paidState))}
        onHide={paidState ? handleCloseAfterPaid : handleDismissTemp}
        backdrop="static"
        keyboard={false}
        centered
        size="lg"
        contentClassName="border-0 shadow-lg"
        style={{ zIndex: 1065 }}
      >
        <Modal.Header
          style={{
            backgroundColor: paidState ? '#ECFDF5' : '#FFFFFF',
            borderBottom: `1px solid ${paidState ? '#A7F3D0' : '#E2E8F0'}`,
            padding: '18px 24px'
          }}
        >
          <div className="d-flex align-items-center justify-content-between w-100 gap-2 flex-wrap">
            <div className="d-flex align-items-center gap-2.5">
              {paidState ? (
                <CheckCircle2 size={22} style={{ color: '#059669' }} />
              ) : (
                <QrCode size={22} style={{ color: '#1E60E6' }} />
              )}
              <div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', letterSpacing: '-0.015em' }}>
                  {paidState ? 'Thanh Toán Bổ Sung Thành Công' : 'Bác Sĩ Chỉ Định Xét Nghiệm Bổ Sung'}
                </div>
                <div style={{ fontSize: '12px', color: '#64748B' }}>
                  {paidState
                    ? `Phiếu ${paidState.orderNumber} đã được tự động chuyển xuống Phòng Lab lấy mẫu.`
                    : `BS. ${activeOrder?.doctorName || 'Phụ trách'} vừa chỉ định thêm xét nghiệm cho lượt khám ${activeOrder?.appointmentCode || ''}`}
                </div>
              </div>
            </div>
            {!paidState && (
              <span
                className="d-inline-flex align-items-center gap-1.5 rounded-pill px-2.5 py-1 fw-semibold"
                style={{ fontSize: '11.5px', backgroundColor: '#FFFBEB', color: '#B45309', border: '1px solid #FDE68A' }}
              >
                <Clock size={12} /> Chờ quét VietQR
              </span>
            )}
          </div>
        </Modal.Header>

        <Modal.Body style={{ backgroundColor: '#F8FAFC', padding: '20px 24px' }}>
          {paidState ? (
            <div className="text-center py-3">
              <div
                className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3"
                style={{ width: 64, height: 64, backgroundColor: '#D1FAE5', color: '#059669' }}
              >
                <CheckCircle2 size={36} />
              </div>
              <h5 className="fw-bold text-dark mb-1">Đã nhận {formatVnd(paidState.amount)}</h5>
              <p className="text-muted small mb-3">
                Chỉ định bổ sung <strong className="font-monospace text-dark">{paidState.orderNumber}</strong> đã chuyển sang trạng thái{' '}
                <strong>Chờ lấy mẫu tại Phòng Lab</strong> và được lưu vào Lịch sử thanh toán &amp; Tiến trình xét nghiệm.
              </p>
              <div className="d-flex justify-content-center gap-2 flex-wrap">
                <Button
                  variant="primary"
                  size="sm"
                  className="rounded-pill px-4 fw-semibold"
                  style={{ backgroundColor: '#1E60E6', borderColor: '#1E60E6' }}
                  onClick={() => {
                    handleCloseAfterPaid();
                    navigate('/patient/tracking');
                  }}
                >
                  Theo dõi tiến trình xét nghiệm
                </Button>
                <Button variant="outline-secondary" size="sm" className="rounded-pill px-4 fw-semibold" onClick={handleCloseAfterPaid}>
                  Đóng
                </Button>
              </div>
            </div>
          ) : (
            <div className="row g-3 align-items-stretch">
              <div className="col-md-5">
                <div
                  className="h-100 d-flex flex-column align-items-center justify-content-center text-center p-3 bg-white"
                  style={{ borderRadius: '14px', border: '1px solid #E2E8F0' }}
                >
                  {checkout?.qrUrl ? (
                    <>
                      <img
                        src={checkout.qrUrl}
                        alt="Mã VietQR SePay"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const fb = buildFallbackVietQrUrl(checkout);
                          if (fb && e.currentTarget.dataset.fallbackApplied !== '1') {
                            e.currentTarget.dataset.fallbackApplied = '1';
                            e.currentTarget.src = fb;
                          }
                        }}
                        style={{ width: '100%', maxWidth: '220px', borderRadius: '10px', border: '1px solid #E2E8F0' }}
                      />
                      <div className="mt-2 small fw-semibold" style={{ color: '#0F172A' }}>
                        Mở App Ngân hàng quét VietQR
                      </div>
                      <div className="text-muted" style={{ fontSize: '11.5px' }}>
                        Hệ thống tự xác nhận sau 3–5 giây
                      </div>
                    </>
                  ) : (
                    <div className="py-4 text-muted small">
                      <CreditCard size={28} className="mb-2 opacity-50" />
                      <div>Quét QR chưa cấu hình trên máy chủ.</div>
                      <div>Vui lòng thanh toán trực tiếp tại Quầy Thu ngân.</div>
                    </div>
                  )}
                </div>
              </div>

              <div className="col-md-7 d-flex flex-column gap-2.5">
                <div className="p-3 bg-white" style={{ borderRadius: '14px', border: '1px solid #E2E8F0' }}>
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <span className="small fw-bold text-dark d-inline-flex align-items-center gap-1.5">
                      <Stethoscope size={14} style={{ color: '#1E60E6' }} />
                      Xét nghiệm chỉ định thêm
                    </span>
                    <code style={{ fontSize: '11.5px', color: '#1E60E6', fontWeight: 700 }}>{activeOrder?.orderNumber}</code>
                  </div>
                  <div className="d-flex flex-column gap-1.5">
                    {(activeOrder?.items || []).map((it) => (
                      <div
                        key={it.testCode}
                        className="d-flex justify-content-between align-items-center gap-2"
                        style={{ fontSize: '13px', padding: '6px 10px', borderRadius: '8px', backgroundColor: '#F8FAFC' }}
                      >
                        <div className="text-dark fw-medium">
                          {it.testName} <span className="text-muted font-monospace" style={{ fontSize: '11px' }}>({it.testCode})</span>
                        </div>
                        <div className="font-monospace fw-bold text-dark text-nowrap">{formatVnd(it.price)}</div>
                      </div>
                    ))}
                  </div>
                  <div className="d-flex justify-content-between align-items-baseline mt-2.5 pt-2 border-top">
                    <span className="small fw-semibold text-muted">Cần thanh toán bổ sung</span>
                    <span className="font-monospace fw-bold" style={{ fontSize: '18px', color: '#1E60E6' }}>
                      {formatVnd(activeOrder?.amount)}
                    </span>
                  </div>
                </div>

                {checkout?.accountNumber && (
                  <div className="p-3 bg-white" style={{ borderRadius: '14px', border: '1px solid #E2E8F0', fontSize: '12.5px' }}>
                    <div className="d-flex justify-content-between py-1">
                      <span className="text-muted">Ngân hàng</span>
                      <span className="fw-semibold text-dark">{checkout.bankCode}</span>
                    </div>
                    <div className="d-flex justify-content-between align-items-center py-1">
                      <span className="text-muted">Số tài khoản</span>
                      <span className="d-inline-flex align-items-center gap-1.5 font-monospace fw-bold text-dark">
                        {checkout.accountNumber}
                        <button
                          type="button"
                          className="btn btn-link p-0 text-primary"
                          onClick={() => handleCopy('acc', checkout.accountNumber)}
                          title="Sao chép STK"
                        >
                          {copiedField === 'acc' ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                      </span>
                    </div>
                    {checkout.accountName && (
                      <div className="d-flex justify-content-between py-1">
                        <span className="text-muted">Chủ tài khoản</span>
                        <span className="fw-semibold text-dark">{checkout.accountName}</span>
                      </div>
                    )}
                    <div className="d-flex justify-content-between align-items-center py-1">
                      <span className="text-muted">Nội dung CK</span>
                      <span className="d-inline-flex align-items-center gap-1.5 font-monospace fw-bold" style={{ color: '#1E60E6' }}>
                        {checkout.transferContent}
                        <button
                          type="button"
                          className="btn btn-link p-0 text-primary"
                          onClick={() => handleCopy('des', checkout.transferContent)}
                          title="Sao chép nội dung"
                        >
                          {copiedField === 'des' ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                      </span>
                    </div>
                  </div>
                )}

              </div>
            </div>
          )}
        </Modal.Body>

        {!paidState && (
          <Modal.Footer
            className="d-flex justify-content-between align-items-center flex-wrap gap-2"
            style={{ backgroundColor: '#FFFFFF', borderTop: '1px solid #E2E8F0', padding: '12px 24px' }}
          >
            <Button variant="outline-secondary" size="sm" className="rounded-pill px-3" onClick={handleDismissTemp}>
              Thanh toán tại quầy (Ẩn tạm)
            </Button>
            <div className="d-flex align-items-center gap-2">
              <span className="small text-muted d-inline-flex align-items-center gap-1.5">
                <Spinner animation="border" size="sm" variant="primary" />
                Đang chờ xác nhận thanh toán...
              </span>
            </div>
          </Modal.Footer>
        )}
      </Modal>
    </>
  );
}
