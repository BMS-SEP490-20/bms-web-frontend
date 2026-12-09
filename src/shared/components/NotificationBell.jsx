import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCheck, Clock } from 'lucide-react';
import api from '../../config/api';
import { getStoredUser, resolveRoleId } from '../../constants/roles';

function formatRelativeTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  return d.toLocaleDateString('vi-VN');
}

export default function NotificationBell({ placement = 'bottom-end', compact = false }) {
  const user = useMemo(() => getStoredUser(), []);
  const userId = user?.id || user?.userId || user?.sub || '';
  const role = useMemo(() => resolveRoleId(user) || '', [user]);

  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState({});
  const buttonRef = useRef(null);
  const dropdownRef = useRef(null);

  const unreadCount = useMemo(
    () => items.filter((n) => !n.isRead && !n.IsRead).length,
    [items]
  );

  const loadNotifications = useCallback(async () => {
    if (!userId) return;
    try {
      setLoading(true);
      const res = await api.get(`/TestOrder/Notification/user/${encodeURIComponent(userId)}`, {
        params: role ? { role } : undefined,
      });
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setItems(list);
    } catch {
      // Keep existing list silently if offline/transient error
    } finally {
      setLoading(false);
    }
  }, [userId, role]);

  useEffect(() => {
    void loadNotifications();
    const timer = setInterval(() => {
      void loadNotifications();
    }, 10000);
    const onRefresh = () => void loadNotifications();
    window.addEventListener('bms:refresh-notifications', onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('bms:refresh-notifications', onRefresh);
    };
  }, [loadNotifications]);

  const updatePopoverPosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const width = Math.min(350, window.innerWidth - 24);
    if (placement === 'top-start') {
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      setPopoverStyle({
        position: 'fixed',
        left: `${left}px`,
        bottom: `${Math.max(12, window.innerHeight - rect.top + 8)}px`,
        width: `${width}px`,
        zIndex: 2050,
      });
    } else {
      const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
      setPopoverStyle({
        position: 'fixed',
        left: `${left}px`,
        top: `${rect.bottom + 8}px`,
        width: `${width}px`,
        zIndex: 2050,
      });
    }
  }, [placement]);

  useEffect(() => {
    if (!open) return undefined;
    updatePopoverPosition();
    const handleClickOutside = (e) => {
      const inBtn = buttonRef.current && buttonRef.current.contains(e.target);
      const inMenu = dropdownRef.current && dropdownRef.current.contains(e.target);
      if (!inBtn && !inMenu) {
        setOpen(false);
      }
    };
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, updatePopoverPosition]);

  if (!userId) return null;

  const markAsRead = async (id) => {
    if (!id) return;
    setItems((prev) =>
      prev.map((n) =>
        (n.notificationId || n.id) === id ? { ...n, isRead: true, IsRead: true } : n
      )
    );
    try {
      await api.put(`/TestOrder/Notification/${encodeURIComponent(id)}/read`);
    } catch {
    }
  };

  const markAllAsRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true, IsRead: true })));
    try {
      await api.put(`/TestOrder/Notification/user/${encodeURIComponent(userId)}/read-all`);
    } catch {
    }
  };

  return (
    <div className="position-relative d-inline-flex align-items-center">
      <style>{`
        @keyframes bmsBellRing {
          0%, 100% { transform: rotate(0deg); }
          15% { transform: rotate(12deg); }
          30% { transform: rotate(-10deg); }
          45% { transform: rotate(7deg); }
          60% { transform: rotate(-5deg); }
          75% { transform: rotate(2deg); }
        }
        .bms-bell-ringing {
          animation: bmsBellRing 2.2s ease-in-out infinite;
          transform-origin: top center;
        }
      `}</style>

      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
          if (!open) void loadNotifications();
        }}
        className="btn btn-light position-relative d-inline-flex align-items-center justify-content-center rounded-circle border"
        style={{
          width: compact ? 32 : 36,
          height: compact ? 32 : 36,
          padding: 0,
          backgroundColor: unreadCount > 0 ? '#FEF2F2' : '#F8FAFC',
          borderColor: unreadCount > 0 ? '#FECACA' : '#E2E8F0',
          color: unreadCount > 0 ? '#DC2626' : '#475569',
        }}
        title={unreadCount > 0 ? `${unreadCount} thông báo chưa đọc` : 'Thông báo'}
        aria-label="Thông báo"
      >
        <Bell size={compact ? 15 : 17} className={unreadCount > 0 ? 'bms-bell-ringing' : ''} />
        {unreadCount > 0 && (
          <span
            className="position-absolute rounded-circle"
            style={{
              top: 2,
              right: 2,
              width: 9,
              height: 9,
              backgroundColor: '#EF4444',
              border: '1.5px solid #FFFFFF',
              boxShadow: '0 0 0 2px rgba(239, 68, 68, 0.25)',
            }}
          />
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={dropdownRef}
            className="bg-white shadow-lg border"
            style={{
              ...popoverStyle,
              borderRadius: '16px',
              borderColor: '#E2E8F0',
              overflow: 'hidden',
            }}
          >
            <div className="d-flex align-items-center justify-content-between px-3 py-2.5 border-bottom bg-light">
              <div className="d-flex align-items-center gap-2">
                <span className="fw-bold text-dark" style={{ fontSize: '13.5px' }}>Thông báo</span>
                {unreadCount > 0 && (
                  <span className="badge bg-danger rounded-pill" style={{ fontSize: '10.5px' }}>
                    {unreadCount} mới
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                  style={{ fontSize: '11.5px', color: '#1E60E6' }}
                  onClick={markAllAsRead}
                >
                  <CheckCheck size={13} /> Đọc tất cả
                </button>
              )}
            </div>

            <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
              {loading && items.length === 0 ? (
                <div className="text-center text-muted small py-4">Đang tải thông báo...</div>
              ) : items.length === 0 ? (
                <div className="text-center text-muted small py-4">Chưa có thông báo mới.</div>
              ) : (
                items.slice(0, 20).map((n) => {
                  const id = n.notificationId || n.id;
                  const isRead = Boolean(n.isRead ?? n.IsRead);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => !isRead && void markAsRead(id)}
                      className="w-100 text-start px-3 py-2.5 border-0 border-bottom d-flex align-items-start gap-2.5"
                      style={{
                        backgroundColor: isRead ? '#FFFFFF' : '#F0F7FF',
                        cursor: isRead ? 'default' : 'pointer',
                      }}
                    >
                      <span
                        className="rounded-circle flex-shrink-0 mt-1"
                        style={{
                          width: 8,
                          height: 8,
                          backgroundColor: isRead ? 'transparent' : '#EF4444',
                        }}
                      />
                      <div className="flex-grow-1 min-w-0">
                        <div className="fw-semibold text-dark" style={{ fontSize: '12.5px', lineHeight: 1.35 }}>
                          {n.title || n.Title || 'Thông báo hệ thống'}
                        </div>
                        <div className="text-muted mt-0.5" style={{ fontSize: '11.5px', lineHeight: 1.4 }}>
                          {n.message || n.Message || ''}
                        </div>
                        <div className="text-muted mt-1 d-flex align-items-center gap-1" style={{ fontSize: '10.5px' }}>
                          <Clock size={10} /> {formatRelativeTime(n.createdAt || n.CreatedAt)}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
