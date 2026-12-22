import React from 'react';
import {
  Barcode as LucideBarcode,
  CheckCircle2,
  AlertTriangle,
  FlaskConical,
  ArrowRight,
  Eye,
  X as LucideX,
  User,
  TestTube2,
} from 'lucide-react';

const TONE_MAP = {
  success: {
    border: '#86efac',
    bg: '#f0fdf4',
    accent: '#15803d',
    icon: CheckCircle2,
  },
  info: {
    border: '#93c5fd',
    bg: '#eff6ff',
    accent: '#1d4ed8',
    icon: LucideBarcode,
  },
  warn: {
    border: '#fcd34d',
    bg: '#fffbeb',
    accent: '#b45309',
    icon: AlertTriangle,
  },
  danger: {
    border: '#fca5a5',
    bg: '#fef2f2',
    accent: '#b91c1c',
    icon: AlertTriangle,
  },
};

export default function ScanIdentityBanner({
  scanResult,
  statusBadge,
  tubeLabel,
  actionLabel,
  actionVariant = 'primary',
  actionBusy = false,
  onAction,
  onViewDetail,
  onClose,
}) {
  if (!scanResult) return null;

  const tone = TONE_MAP[scanResult.tone] || TONE_MAP.info;
  const IconComp = tone.icon;
  const sample = scanResult.sample;

  return (
    <div
      className="rounded-3 p-3 mb-3 shadow-sm"
      style={{
        backgroundColor: tone.bg,
        border: `1.5px solid ${tone.border}`,
      }}
    >
      <div className="d-flex flex-wrap align-items-start justify-content-between gap-3">
        <div className="d-flex align-items-start gap-2.5 flex-grow-1" style={{ minWidth: 260 }}>
          <div
            className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 mt-0.5"
            style={{
              width: 36,
              height: 36,
              backgroundColor: '#ffffff',
              border: `1px solid ${tone.border}`,
              color: tone.accent,
            }}
          >
            <IconComp size={18} />
          </div>

          <div className="flex-grow-1">
            <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
              <span className="fw-bold" style={{ color: tone.accent, fontSize: '0.92rem' }}>
                {scanResult.headline}
              </span>
              {sample?.barcode && (
                <span className="badge bg-white text-dark border font-monospace">
                  {sample.barcode}
                </span>
              )}
              {statusBadge && (
                <span className={`badge border ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
              )}
            </div>

            {sample ? (
              <div className="d-flex flex-wrap align-items-center gap-3 text-dark small">
                <span className="d-inline-flex align-items-center gap-1">
                  <User size={13} className="text-muted" />
                  <strong>{sample.patientName || 'Chưa rõ tên BN'}</strong>
                  {sample.patientId ? <span className="text-muted font-monospace">({sample.patientId})</span> : null}
                </span>
                <span className="d-inline-flex align-items-center gap-1">
                  <FlaskConical size={13} className="text-muted" />
                  <span>Gói: <strong>{sample.testPackageName || sample.packageName || '—'}</strong></span>
                </span>
                {tubeLabel && (
                  <span className="d-inline-flex align-items-center gap-1">
                    <TestTube2 size={13} className="text-muted" />
                    <span>{tubeLabel}</span>
                  </span>
                )}
              </div>
            ) : null}

            {scanResult.detail && (
              <div className="text-muted small mt-1">{scanResult.detail}</div>
            )}
          </div>
        </div>

        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          {sample && onViewDetail && (
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3 d-inline-flex align-items-center gap-1 bg-white"
              onClick={() => onViewDetail(sample)}
            >
              <Eye size={13} />
              <span>Chi tiết</span>
            </button>
          )}
          {actionLabel && onAction && (
            <button
              type="button"
              className={`btn btn-sm btn-${actionVariant} rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1`}
              disabled={actionBusy}
              onClick={onAction}
            >
              <span>{actionLabel}</span>
              <ArrowRight size={13} />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              className="btn btn-sm btn-link text-muted p-1"
              onClick={onClose}
              title="Đóng thông báo quét"
            >
              <LucideX size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
