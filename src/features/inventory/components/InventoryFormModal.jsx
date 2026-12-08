/** @file InventoryFormModal.jsx
 * @description Inventory lot form with server validation feedback and protection against duplicate submissions.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Col, Form, Modal, Row } from 'react-bootstrap';
import { createInventory, updateInventory, inventoryError } from '../api/inventoryApi';

const empty = { code: '', lotNumber: '', unit: '', name: '', manufacturer: '', quantity: '', minimumStock: '', expiryDate: '', reason: '' };

const MAX_STOCK_LIMIT = 1000000;

/** Captures lot identity, opening balance and the reason recorded with the operation. */
export default function InventoryFormModal({ show, item, onHide, onSaved }) {
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const inFlight = useRef(false);
  const todayStr = new Date().toISOString().slice(0, 10);
  const maxExpiryStr = `${new Date().getFullYear() + 15}-12-31`;

  useEffect(() => { if (show) {
    setForm(item ? { code: item.code, lotNumber: item.lotNumber, unit: item.unit, name: item.name,
      manufacturer: item.manufacturer, quantity: String(item.quantity), minimumStock: String(item.minimumStock),
      expiryDate: item.expiryDate?.slice(0, 10) || '', reason: '' } : { ...empty });
    setError('');
    setConfirmDiscard(false);
  } }, [show, item]);
  const change = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (error) setError('');
  };
  const close = () => {
    if (saving) return;
    if (Object.values(form).some(Boolean)) {
      setConfirmDiscard(true);
    } else {
      onHide();
    }
  };
  const submit = async (event) => {
    event.preventDefault();
    if (inFlight.current) return;
    const payload = { ...form, code: form.code.trim(), lotNumber: form.lotNumber.trim(), unit: form.unit.trim(),
      name: form.name.trim(), manufacturer: form.manufacturer.trim(), reason: form.reason.trim(),
      quantity: Number(form.quantity), minimumStock: Number(form.minimumStock) };
    if (!payload.code || !payload.lotNumber || !payload.unit || !payload.name || !payload.manufacturer) {
      setError('Vui lòng nhập đầy đủ mã hóa chất, số lô, đơn vị tính, tên hóa chất và hãng sản xuất.'); return;
    }
    if (form.quantity === '' || !Number.isFinite(payload.quantity) || payload.quantity < 0 || payload.quantity > MAX_STOCK_LIMIT) {
      setError(`Số lượng tồn kho phải nằm trong khoảng từ 0 đến ${new Intl.NumberFormat('vi-VN').format(MAX_STOCK_LIMIT)}.`); return;
    }
    if (form.minimumStock === '' || !Number.isFinite(payload.minimumStock) || payload.minimumStock < 0 || payload.minimumStock > MAX_STOCK_LIMIT) {
      setError(`Mức tồn tối thiểu phải nằm trong khoảng từ 0 đến ${new Intl.NumberFormat('vi-VN').format(MAX_STOCK_LIMIT)}.`); return;
    }
    if (!payload.expiryDate) {
      setError('Vui lòng chọn hạn sử dụng của lô hóa chất.'); return;
    }
    if (!item && payload.expiryDate < todayStr) {
      setError('Hạn sử dụng khi nhập lô mới không được nhỏ hơn ngày hiện tại.'); return;
    }
    if (payload.expiryDate > maxExpiryStr || payload.expiryDate < '2000-01-01') {
      setError(`Hạn sử dụng không hợp lệ (chỉ chấp nhận từ năm 2000 đến ${new Date().getFullYear() + 15}).`); return;
    }
    if (payload.reason.length < 5) {
      setError('Lý do nhập/điều chỉnh phải có tối thiểu 5 ký tự.'); return;
    }
    inFlight.current = true; setSaving(true); setError('');
    try {
      if (item) {
        const { code, lotNumber, unit, ...values } = payload;
        await updateInventory(item.id, { ...values, expectedRevision: item.revision });
      } else await createInventory(payload);
      onSaved(item ? 'Đã cập nhật lô hóa chất thành công.' : 'Đã thêm lô hóa chất thành công.');
    }
    catch (err) { setError(inventoryError(err)); }
    finally { inFlight.current = false; setSaving(false); }
  };
  return <Modal show={show} onHide={close} backdrop="static" keyboard={!saving} size="lg">
    <Modal.Header closeButton={!saving}><Modal.Title className="h5">{item ? 'Cập nhật lô hóa chất' : 'Thêm lô hóa chất'}</Modal.Title></Modal.Header>
    <Form noValidate onSubmit={submit}><Modal.Body>
      {error && <Alert variant="danger" role="alert" dismissible onClose={() => setError('')}>{error}</Alert>}
      {confirmDiscard && (
        <Alert variant="warning" className="d-flex align-items-center justify-content-between gap-2">
          <span>Bạn có dữ liệu chưa lưu. Bạn chắc chắn muốn hủy bỏ?</span>
          <div className="d-flex gap-2 flex-shrink-0">
            <Button size="sm" variant="outline-secondary" onClick={() => setConfirmDiscard(false)}>Tiếp tục nhập</Button>
            <Button size="sm" variant="danger" onClick={() => { setConfirmDiscard(false); onHide(); }}>Bỏ &amp; Đóng</Button>
          </div>
        </Alert>
      )}
      {item && <Alert variant="info">Mã hóa chất, số lô và đơn vị được giữ nguyên để bảo toàn lịch sử. Điều chỉnh số lượng cần nêu rõ lý do kiểm kê.</Alert>}
      <fieldset disabled={saving}><Row className="g-3">
        {[['code', 'Mã hóa chất', 50], ['lotNumber', 'Số lô', 80], ['unit', 'Đơn vị tính', 30], ['name', 'Tên hóa chất', 200], ['manufacturer', 'Hãng sản xuất', 100]].map(([key, label, max]) => <Col md={key === 'name' ? 12 : 6} key={key}>
          <Form.Label htmlFor={`lot-${key}`}>{label} <span className="text-danger">*</span></Form.Label>
          <Form.Control id={`lot-${key}`} value={form[key]} maxLength={max} readOnly={Boolean(item) && ['code', 'lotNumber', 'unit'].includes(key)} onChange={(e) => change(key, e.target.value)} />
        </Col>)}
        {[['quantity', item ? 'Số lượng sau kiểm kê' : 'Tồn kho ban đầu'], ['minimumStock', 'Mức tồn tối thiểu']].map(([key, label]) => <Col md={6} key={key}>
          <Form.Label htmlFor={`lot-${key}`}>{label} *</Form.Label><Form.Control id={`lot-${key}`} type="number" min="0" max={MAX_STOCK_LIMIT} step="0.001" value={form[key]} onChange={(e) => change(key, e.target.value)} />
        </Col>)}
        <Col md={6}><Form.Label htmlFor="lot-expiryDate">Hạn dùng *</Form.Label><Form.Control id="lot-expiryDate" type="date" min={item ? '2000-01-01' : todayStr} max={maxExpiryStr} value={form.expiryDate} onChange={(e) => change('expiryDate', e.target.value)} /></Col>
        <Col xs={12}><Form.Label htmlFor="lot-reason">{item ? 'Lý do điều chỉnh' : 'Lý do / Ghi nhận nhập ban đầu'} *</Form.Label><Form.Control id="lot-reason" as="textarea" rows={3} maxLength={500} value={form.reason} onChange={(e) => change('reason', e.target.value)} /><Form.Text>Lý do được lưu cùng tài khoản và thời gian thực hiện (tối thiểu 5 ký tự). Số lượng từ 0 – 1.000.000, tối đa 3 chữ số thập phân.</Form.Text></Col>
      </Row></fieldset>
    </Modal.Body><Modal.Footer><Button variant="outline-secondary" onClick={close} disabled={saving}>Hủy</Button><Button type="submit" disabled={saving}>{saving ? 'Đang lưu…' : item ? 'Lưu thay đổi' : 'Thêm lô'}</Button></Modal.Footer></Form>
  </Modal>;
}
