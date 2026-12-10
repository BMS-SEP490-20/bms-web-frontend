/**
 * @file viewShiftApi.js
 * @description API client for UC35 / UC36 – View Shifts & Manage Shifts.
 * Uses ShiftsController: GET /api/shifts & /api/v1/shifts
 */

const rawBase = import.meta.env.VITE_API_BASE_URL || '/api';
const API_ROOT = rawBase.endsWith('/api') ? rawBase : `${rawBase.replace(/\/+$/, '')}/api`;
const BASE = `${API_ROOT}/shifts`;
const SCHEDULES_BASE = `${API_ROOT}/schedules`;

function authHeaders() {
  const token =
    localStorage.getItem('bms_access_token') ||
    sessionStorage.getItem('bms_access_token') ||
    localStorage.getItem('bms_token') ||
    sessionStorage.getItem('bms_token') ||
    localStorage.getItem('accessToken') ||
    sessionStorage.getItem('accessToken') ||
    localStorage.getItem('token') ||
    sessionStorage.getItem('token');

  return {
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function handle(res) {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || err.Message || err.title || err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

function unwrapItems(data) {
  if (Array.isArray(data)) return data;
  return data?.items ?? data?.Items ?? data?.data ?? [];
}

/**
 * @param {string} from YYYY-MM-DD
 * @param {string} to YYYY-MM-DD
 * @param {string} [specialty] mapped to department filter when supported
 */
async function list(from, to, specialty, employeeId) {
  const q = new URLSearchParams();
  if (from) q.set('fromDate', from);
  if (to) q.set('toDate', to);
  if (specialty) q.set('department', specialty);
  if (employeeId) q.set('employeeId', employeeId);
  q.set('page', '1');
  q.set('pageSize', '250');
  const res = await fetch(`${BASE}?${q}`, { headers: authHeaders() });
  const data = await handle(res);
  return unwrapItems(data);
}

/** Shifts on one day */
async function byDay(date) {
  const q = new URLSearchParams();
  if (date) {
    q.set('fromDate', date);
    q.set('toDate', date);
  }
  q.set('page', '1');
  q.set('pageSize', '250');
  const res = await fetch(`${BASE}?${q}`, { headers: authHeaders() });
  const data = await handle(res);
  return unwrapItems(data);
}

/**
 * Fetches available clinical and laboratory rooms for shift assignment dropdowns.
 * @returns {Promise<Array<{id: string, name: string}>>}
 */
async function getRooms() {
  const res = await fetch(`${BASE}/rooms`, { headers: authHeaders() });
  const data = await handle(res);
  return unwrapItems(data);
}

/**
 * Creates a personal schedule shift for the authenticated staff member (UC50).
 * @param {Object} payload CreateShiftRequest payload.
 * @returns {Promise<Object>} Created ShiftDto.
 */
async function createPersonalSchedule(payload) {
  const res = await fetch(SCHEDULES_BASE, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handle(res);
}

/**
 * Updates an existing personal schedule shift owned by the authenticated staff member (UC51).
 * @param {string} id Shift identifier.
 * @param {Object} payload UpdateShiftRequest payload.
 * @returns {Promise<Object>} Updated ShiftDto.
 */
async function updatePersonalSchedule(id, payload) {
  const res = await fetch(`${SCHEDULES_BASE}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handle(res);
}

/**
 * Deletes an unused personal schedule shift owned by the authenticated staff member (UC52).
 * @param {string} id Shift identifier.
 * @returns {Promise<void>}
 */
async function deletePersonalSchedule(id) {
  const res = await fetch(`${SCHEDULES_BASE}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || err.Message || err.title || err.detail || `HTTP ${res.status}`);
  }
}

export const viewShiftApi = {
  list,
  byDay,
  getRooms,
  createPersonalSchedule,
  updatePersonalSchedule,
  deletePersonalSchedule,
};

export default viewShiftApi;
