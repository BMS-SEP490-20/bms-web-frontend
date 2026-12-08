import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import { Calendar } from 'lucide-react';

const MIN_YEAR = 1900;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function getDaysInMonth(month, year) {
  return new Date(year, month, 0).getDate();
}

export function formatIsoToDisplay(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return '';
  const m = isoStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function parseIsoParts(isoStr) {
  const now = new Date();
  const fallbackYear = now.getFullYear() - 25;
  if (isoStr && typeof isoStr === 'string') {
    const m = isoStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      return {
        day: Number(m[3]),
        month: Number(m[2]),
        year: Number(m[1]),
      };
    }
  }
  return { day: 1, month: 1, year: fallbackYear };
}

function autoFormatDateInput(raw) {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function WheelColumn({ label, items, value, onChange, formatItem = pad2 }) {
  const listRef = useRef(null);
  const suppressScrollRef = useRef(false);
  const scrollTimerRef = useRef(null);
  const dragRef = useRef({ active: false, startY: 0, startTop: 0, moved: false });
  const [dragging, setDragging] = useState(false);
  const ITEM_HEIGHT = 36;
  const currentIdx = Math.max(0, items.indexOf(value));

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const targetTop = currentIdx * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      suppressScrollRef.current = true;
      el.scrollTop = targetTop;
      clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        suppressScrollRef.current = false;
      }, 80);
    }
  }, [currentIdx]);

  useEffect(() => () => clearTimeout(scrollTimerRef.current), []);

  const handleScroll = () => {
    if (suppressScrollRef.current) return;
    const el = listRef.current;
    if (!el) return;
    const idx = Math.round(el.scrollTop / ITEM_HEIGHT);
    const clamped = Math.min(items.length - 1, Math.max(0, idx));
    if (items[clamped] !== undefined && items[clamped] !== value) {
      onChange(items[clamped]);
    }
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 1 : -1;
    const nextIdx = Math.min(items.length - 1, Math.max(0, currentIdx + delta));
    if (items[nextIdx] !== undefined && items[nextIdx] !== value) {
      onChange(items[nextIdx]);
    }
  };

  const handleMouseDown = (e) => {
    const el = listRef.current;
    if (!el) return;
    dragRef.current = {
      active: true,
      startY: e.clientY,
      startTop: el.scrollTop,
      moved: false,
    };
    setDragging(true);
  };

  const handleMouseMove = (e) => {
    if (!dragRef.current.active) return;
    const el = listRef.current;
    if (!el) return;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dy) > 3) dragRef.current.moved = true;
    el.scrollTop = dragRef.current.startTop - dy;
  };

  const stopDrag = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
  };

  return (
    <div className="d-flex flex-column align-items-center flex-fill" style={{ minWidth: 82 }}>
      <span className="text-muted small fw-semibold mb-1">{label}</span>

      <div
        className="position-relative w-100 border rounded bg-white"
        style={{ height: ITEM_HEIGHT * 3, overflow: 'hidden' }}
      >
        <div
          className="position-absolute start-0 end-0 pe-none"
          style={{
            top: ITEM_HEIGHT,
            height: ITEM_HEIGHT,
            backgroundColor: 'rgba(13, 110, 253, 0.1)',
            borderTop: '1px solid rgba(13, 110, 253, 0.35)',
            borderBottom: '1px solid rgba(13, 110, 253, 0.35)',
          }}
        />
        <div
          ref={listRef}
          onScroll={handleScroll}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={stopDrag}
          onMouseLeave={stopDrag}
          className="h-100 overflow-auto"
          style={{
            scrollSnapType: dragging ? 'none' : 'y mandatory',
            paddingTop: ITEM_HEIGHT,
            paddingBottom: ITEM_HEIGHT,
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
            cursor: dragging ? 'grabbing' : 'grab',
          }}
        >
          {items.map((item) => {
            const active = item === value;
            return (
              <div
                key={item}
                onClick={() => {
                  if (!dragRef.current.moved) onChange(item);
                }}
                className={`d-flex align-items-center justify-content-center ${active ? 'fw-bold text-primary fs-5' : 'text-secondary'
                  }`}
                style={{
                  height: ITEM_HEIGHT,
                  scrollSnapAlign: 'center',
                  userSelect: 'none',
                }}
              >
                {formatItem(item)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Popup chọn ngày sinh gồm 2 dòng đồng bộ 2 chiều:
 * - Dòng 1: Nhập tay theo định dạng dd/mm/yyyy
 * - Dòng 2: Kéo lên xuống / cuộn chọn Ngày - Tháng - Năm
 */
export function DateOfBirthPickerModal({ show, value, onHide, onConfirm }) {
  const maxYear = new Date().getFullYear();
  const [parts, setParts] = useState(() => parseIsoParts(value));
  const [textInput, setTextInput] = useState(() =>
    value ? formatIsoToDisplay(value) : ''
  );
  const [inputError, setInputError] = useState('');

  useEffect(() => {
    if (show) {
      const nextParts = parseIsoParts(value);
      setParts(nextParts);
      setTextInput(
        value
          ? formatIsoToDisplay(value)
          : `${pad2(nextParts.day)}/${pad2(nextParts.month)}/${nextParts.year}`
      );
      setInputError('');
    }
  }, [show, value]);

  const syncFromWheel = useCallback((nextDay, nextMonth, nextYear) => {
    const maxDay = getDaysInMonth(nextMonth, nextYear);
    const clampedDay = Math.min(nextDay, maxDay);
    setParts({ day: clampedDay, month: nextMonth, year: nextYear });
    setTextInput(`${pad2(clampedDay)}/${pad2(nextMonth)}/${nextYear}`);
    setInputError('');
  }, []);

  const handleTextChange = (e) => {
    const formatted = autoFormatDateInput(e.target.value);
    setTextInput(formatted);

    if (formatted.length < 10) {
      setInputError('');
      return;
    }

    const match = formatted.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) {
      setInputError('Định dạng phải là dd/mm/yyyy.');
      return;
    }

    const d = Number(match[1]);
    const m = Number(match[2]);
    const y = Number(match[3]);

    if (y < MIN_YEAR || y > maxYear) {
      setInputError(`Năm phải nằm trong khoảng ${MIN_YEAR} – ${maxYear}.`);
      return;
    }
    if (m < 1 || m > 12) {
      setInputError('Tháng phải từ 01 đến 12.');
      return;
    }
    const maxDay = getDaysInMonth(m, y);
    if (d < 1 || d > maxDay) {
      setInputError(`Tháng ${pad2(m)}/${y} chỉ có tối đa ${maxDay} ngày.`);
      return;
    }

    setInputError('');
    setParts({ day: d, month: m, year: y });
  };

  const maxDayOfSelected = getDaysInMonth(parts.month, parts.year);
  const dayItems = Array.from({ length: maxDayOfSelected }, (_, i) => i + 1);
  const monthItems = Array.from({ length: 12 }, (_, i) => i + 1);
  const yearItems = Array.from(
    { length: maxYear - MIN_YEAR + 1 },
    (_, i) => maxYear - i
  );

  const handleApply = () => {
    if (inputError) return;
    if (textInput && textInput.length === 10) {
      const m = textInput.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (m) {
        onConfirm(`${m[3]}-${m[2]}-${m[1]}`);
        onHide();
        return;
      }
    }
    onConfirm(`${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`);
    onHide();
  };

  return (
    <Modal show={show} onHide={onHide} centered size="sm">
      <Modal.Header closeButton className="py-2">
        <Modal.Title className="fs-6 fw-bold d-flex align-items-center gap-2">
          <Calendar size={18} className="text-primary" />
          Chọn ngày tháng năm sinh
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="d-flex flex-column gap-3">
        <div>
          <Form.Label className="small fw-semibold text-muted mb-1">
            Nhập trực tiếp (dd/mm/yyyy)
          </Form.Label>
          <Form.Control
            type="text"
            inputMode="numeric"
            placeholder="dd/mm/yyyy"
            maxLength={10}
            value={textInput}
            onChange={handleTextChange}
            isInvalid={!!inputError}
            className="text-center fw-semibold fs-5"
            autoFocus
          />
          {inputError && (
            <div className="text-danger small mt-1">{inputError}</div>
          )}
        </div>

        <div className="border-top pt-2">
          <div className="d-flex gap-2">
            <WheelColumn
              label="Ngày (dd)"
              items={dayItems}
              value={parts.day}
              onChange={(d) => syncFromWheel(d, parts.month, parts.year)}
            />
            <WheelColumn
              label="Tháng (mm)"
              items={monthItems}
              value={parts.month}
              onChange={(m) => syncFromWheel(parts.day, m, parts.year)}
            />
            <WheelColumn
              label="Năm (yyyy)"
              items={yearItems}
              value={parts.year}
              onChange={(y) => syncFromWheel(parts.day, parts.month, y)}
              formatItem={(y) => String(y)}
            />
          </div>
        </div>
      </Modal.Body>
      <Modal.Footer className="py-2 d-flex justify-content-center">
        <div className="d-flex gap-2">
          <Button variant="light" size="sm" onClick={onHide}>
            Hủy
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleApply}
            disabled={!!inputError}
          >
            Xác nhận
          </Button>
        </div>
      </Modal.Footer>
    </Modal>
  );
}
