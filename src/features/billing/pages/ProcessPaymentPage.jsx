/**
 * Appointment checkout. Shows a SePay VietQR and waits for the bank webhook to confirm the appointment.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../../../config/api';
import { ROLES, resolveRoleId, getStoredUser } from '../../../constants/roles';
import './ProcessPaymentPage.css';

function money(value) {
  return `${new Intl.NumberFormat('vi-VN').format(value || 0)} đ`;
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

function Invoice({ checkout, paymentMethod, canCollectCash, onSwitchMethod, onDone, onBack, onSimulate, simulating }) {
  const isAdditional = Boolean(checkout.isAdditionalOrder || checkout.orderNumber);
  const isCash = canCollectCash && paymentMethod === 'CASH';
  return (
    <section className="bms-sepay-card">
      <header className="bms-sepay-head">
        <div>
          <p>{isAdditional ? 'Hóa đơn chỉ định bổ sung' : (isCash ? 'Hóa đơn thanh toán tiền mặt tại quầy' : 'Phiếu thanh toán')}</p>
          <h1>{isAdditional ? (checkout.orderNumber || checkout.appointmentCode) : checkout.appointmentCode}</h1>
        </div>
        <span className={`bms-sepay-status${checkout.paid ? ' is-paid' : ''}`}>
          {checkout.paid ? null : <i />}
          {checkout.paid ? (isCash ? 'Đã thanh toán (Tiền mặt)' : 'Đã thanh toán') : (isCash ? 'Chờ thu tiền mặt' : 'Đang chờ thanh toán')}
        </span>
      </header>

      {!checkout.paid && !isCash && checkout.qrUrl ? (
        <img
          src={checkout.qrUrl}
          alt="Mã QR chuyển khoản"
          referrerPolicy="no-referrer"
          onError={(e) => {
            const fb = buildFallbackVietQrUrl(checkout);
            if (fb && e.currentTarget.dataset.fallbackApplied !== '1') {
              e.currentTarget.dataset.fallbackApplied = '1';
              e.currentTarget.src = fb;
            }
          }}
        />
      ) : null}

      <h2>{isAdditional ? 'Thông tin chỉ định bổ sung' : 'Lịch khám'}</h2>
      <dl>
        <div><dt>Gói xét nghiệm</dt><dd>{checkout.packageName || '—'}</dd></div>
        {isAdditional && checkout.appointmentCode ? <div><dt>Mã lịch hẹn gốc</dt><dd>{checkout.appointmentCode}</dd></div> : null}
        <div><dt>Ngày khám</dt><dd>{checkout.visitDate || '—'}</dd></div>
        <div><dt>Khung giờ</dt><dd>{checkout.slotTime || '—'}</dd></div>
        <div><dt>Bác sĩ</dt><dd>{checkout.doctorName || '—'}</dd></div>
        <div><dt>Phòng</dt><dd>{checkout.roomName || '—'}</dd></div>
      </dl>

      <h2>{isCash ? 'Thanh toán tiền mặt tại quầy' : 'Chuyển khoản'}</h2>
      <dl>
        {!isCash && (
          <>
            <div><dt>Ngân hàng</dt><dd>{checkout.bankCode || '—'}</dd></div>
            <div><dt>Số tài khoản</dt><dd>{checkout.accountNumber || '—'}</dd></div>
            <div><dt>Chủ tài khoản</dt><dd>{checkout.accountName || '—'}</dd></div>
            <div><dt>Nội dung</dt><dd>{checkout.transferContent || '—'}</dd></div>
          </>
        )}
        {isCash && (
          <div><dt>Hình thức</dt><dd>💵 Thu tiền mặt trực tiếp tại quầy Lễ tân</dd></div>
        )}
        {checkout.paid ? <div><dt>Mã giao dịch</dt><dd>{checkout.transactionId || '—'}</dd></div> : null}
        {checkout.paid ? <div><dt>Thời điểm</dt><dd>{checkout.paidAt || '—'}</dd></div> : null}
        <div className="is-amount">
          <dt>Số tiền</dt>
          <dd>
            <div>{money(checkout.amount)}</div>
          </dd>
        </div>
      </dl>

      {canCollectCash && !checkout.paid && isCash && onSimulate ? (
        <button type="button" className="bms-sepay-done" disabled={simulating} onClick={onSimulate}>
          {simulating ? 'Đang xác nhận...' : 'Xác nhận đã thu tiền mặt tại quầy'}
        </button>
      ) : null}
      {canCollectCash && !checkout.paid && !isCash && checkout.allowSandbox && onSimulate ? (
        <button type="button" className="bms-sepay-done" disabled={simulating} onClick={onSimulate}>
          {simulating ? 'Đang xác nhận...' : 'Xác nhận đã thu tiền (Nhân viên)'}
        </button>
      ) : null}
      {canCollectCash && !checkout.paid && onSwitchMethod ? (
        <button type="button" className="bms-sepay-back" onClick={onSwitchMethod}>
          {isCash ? 'Chuyển sang thanh toán Chuyển khoản (VietQR)' : 'Chuyển sang thu Tiền mặt tại quầy'}
        </button>
      ) : null}
      {!canCollectCash && !checkout.paid ? (
        <p className="small text-muted text-center mb-2">
          Chuyển khoản đúng nội dung để hệ thống tự động xác nhận, hoặc đóng tiền mặt trực tiếp tại quầy Lễ tân.
        </p>
      ) : null}
      {checkout.paid ? (
        <>
          <button type="button" className="bms-sepay-done" onClick={onDone}>
            {isAdditional ? 'Theo dõi tiến trình xét nghiệm' : 'Xem sổ lịch hẹn (Đã xác nhận)'}
          </button>
          <button type="button" className="bms-sepay-back" onClick={() => window.print()}>
            🖨️ In hóa đơn
          </button>
        </>
      ) : null}
      <button type="button" className="bms-sepay-back" onClick={onBack}>Quay lại</button>
    </section>
  );
}

export default function ProcessPaymentPage() {
  const navigate = useNavigate();
  const { invoiceId: routeInvoiceId } = useParams();
  const [searchParams] = useSearchParams();
  const canCollectCash = useMemo(
    () => [ROLES.RECEPTIONIST, ROLES.MANAGER, ROLES.ADMIN].includes(resolveRoleId(getStoredUser())),
    []
  );
  const orderId = searchParams.get('orderId') || '';
  const appointmentId = searchParams.get('appointmentId') || searchParams.get('id') || routeInvoiceId || '';
  const initialMethod =
    canCollectCash && (searchParams.get('method') || 'TRANSFER').toUpperCase() === 'CASH'
      ? 'CASH'
      : 'TRANSFER';
  const [paymentMethod, setPaymentMethod] = useState(initialMethod);
  const isOrderMode = Boolean(orderId);
  const targetId = isOrderMode ? orderId : appointmentId;
  const [checkout, setCheckout] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [paidNotice, setPaidNotice] = useState(false);
  const noticed = useRef(false);

  useEffect(() => {
    if (!checkout?.paid || noticed.current) return undefined;
    noticed.current = true;
    setPaidNotice(true);
    const hide = setTimeout(() => setPaidNotice(false), 4000);
    return () => clearTimeout(hide);
  }, [checkout?.paid]);

  useEffect(() => {
    if (!targetId) {
      setError('Thiếu mã lịch hẹn hoặc mã chỉ định.');
      setLoading(false);
      return undefined;
    }

    const checkoutUrl = isOrderMode
      ? `/payments/sepay/order-checkout/${encodeURIComponent(targetId)}`
      : `/payments/sepay/checkout/${encodeURIComponent(targetId)}`;
    const statusUrl = isOrderMode
      ? `/payments/sepay/order-status/${encodeURIComponent(targetId)}`
      : `/payments/sepay/status/${encodeURIComponent(targetId)}`;

    let active = true;
    const load = async () => {
      try {
        const res = await api.get(checkoutUrl);
        if (!active) return;
        setCheckout(res.data?.data || null);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err?.response?.data?.message || 'Không tải được phiếu thanh toán.');
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    let settled = false;
    const timer = setInterval(async () => {
      if (settled) return;
      try {
        const res = await api.get(statusUrl);
        if (!active) return;
        if (res.data?.data?.paid) {
          settled = true;
          clearInterval(timer);
          const full = await api.get(checkoutUrl);
          if (!active) return;
          setCheckout(full.data?.data || null);
        }
      } catch {
      }
    }, 3000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [targetId, isOrderMode]);

  const handleSimulate = async () => {
    if (!canCollectCash || !targetId || simulating) return;
    setSimulating(true);
    try {
      const simUrl = isOrderMode
        ? `/payments/sepay/order-simulate/${encodeURIComponent(targetId)}`
        : `/payments/sepay/simulate/${encodeURIComponent(targetId)}`;
      const checkoutUrl = isOrderMode
        ? `/payments/sepay/order-checkout/${encodeURIComponent(targetId)}`
        : `/payments/sepay/checkout/${encodeURIComponent(targetId)}`;
      await api.post(simUrl);
      const full = await api.get(checkoutUrl);
      setCheckout(full.data?.data || null);
      if (isOrderMode) {
        window.dispatchEvent(new CustomEvent('bms:addon-order-paid', { detail: { orderId: targetId } }));
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Không thể xác nhận thanh toán.');
    } finally {
      setSimulating(false);
    }
  };

  if (loading) {
    return (
      <div className="bms-sepay-page">
        <span className="bms-sepay-status"><i />Đang tải phiếu</span>
      </div>
    );
  }

  if (error || !checkout) {
    return (
      <div className="bms-sepay-page">
        <p>{error || 'Không tải được phiếu thanh toán.'}</p>
        <Link to="/appointments">Về lịch khám</Link>
      </div>
    );
  }

  return (
    <div className="bms-sepay-page">
      {paidNotice ? <div className="bms-sepay-toast" role="status">Đã nhận thanh toán.</div> : null}
      <Invoice
        checkout={checkout}
        paymentMethod={canCollectCash ? paymentMethod : 'TRANSFER'}
        canCollectCash={canCollectCash}
        onSwitchMethod={canCollectCash ? () => setPaymentMethod((m) => (m === 'CASH' ? 'TRANSFER' : 'CASH')) : null}
        onDone={() => navigate(isOrderMode ? '/patient/tracking' : '/appointments')}
        onBack={() => navigate(-1)}
        onSimulate={canCollectCash ? handleSimulate : null}
        simulating={simulating}
      />
    </div>
  );
}
