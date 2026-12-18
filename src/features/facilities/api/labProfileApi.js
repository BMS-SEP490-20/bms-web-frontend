/**
 * @file labProfileApi.js
 * @description API client for Lab Staff Professional Profiles (`/api/lab-profiles`).
 *
 * Business scope:
 * - Manages professional credentials (`fullName`, `qualification`, `assignedRoom`) linked 1-1
 *   to active Laboratory staff accounts without touching login credentials or roles.
 * - Enforces optimistic concurrency (`expectedRevision`) and mandatory audit reasons (`5–500` chars)
 *   for Create, Update, and Archive (soft-delete) operations.
 * - Read operations are available to Admin and Manager; mutations require Admin role.
 */

import api from '../../../config/api';

/**
 * Extracts a human-readable Vietnamese error message from Axios error responses.
 *
 * @param {unknown} error - Caught error object from Axios.
 * @param {string} fallbackMessage - Default message when the server provides no detail.
 * @returns {string} Display-ready error message.
 */
export function extractLabProfileError(error, fallbackMessage) {
    const data = error?.response?.data;
    if (typeof data === 'string' && data.trim()) {
        return data.trim();
    }
    if (data?.message) {
        return data.message;
    }
    if (data?.detail) {
        return data.detail;
    }
    if (data?.errors && typeof data.errors === 'object') {
        const firstList = Object.values(data.errors).find((v) => Array.isArray(v) && v.length > 0);
        if (firstList) {
            return String(firstList[0]);
        }
    }
    return error?.message || fallbackMessage;
}

export const labProfileApi = {
    /**
     * Fetches paginated Lab professional profiles with optional search, room, and date-range filters.
     *
     * @param {{ search?: string, roomId?: string, createdFrom?: string, createdTo?: string, page?: number, pageSize?: number }} [params]
     * @returns {Promise<{ items: Array, total: number, page: number, pageSize: number, totalPages: number }>}
     */
    async list(params = {}) {
        const cleanParams = {};
        if (params.search?.trim()) cleanParams.search = params.search.trim();
        if (params.roomId && params.roomId !== 'ALL') cleanParams.roomId = params.roomId;
        if (params.createdFrom) cleanParams.createdFrom = params.createdFrom;
        if (params.createdTo) cleanParams.createdTo = params.createdTo;
        cleanParams.page = params.page || 1;
        cleanParams.pageSize = params.pageSize || 10;

        const res = await api.get('/lab-profiles', { params: cleanParams });
        const data = res?.data || {};
        return {
            items: Array.isArray(data.items) ? data.items : [],
            total: Number(data.total ?? 0),
            page: Number(data.page ?? cleanParams.page),
            pageSize: Number(data.pageSize ?? cleanParams.pageSize),
            totalPages: Number(data.totalPages ?? 1)
        };
    },

    /**
     * Fetches a single Lab professional profile by its linked account ID.
     *
     * @param {string} id - Linked staff account ID.
     * @returns {Promise<object>} Profile detail DTO.
     */
    async getById(id) {
        const res = await api.get(`/lab-profiles/${encodeURIComponent(id)}`);
        return res?.data;
    },

    /**
     * Fetches active Lab room references available for profile assignment.
     *
     * @returns {Promise<Array<{ id: string, code: string, name: string }>>}
     */
    async getRooms() {
        const res = await api.get('/lab-profiles/rooms');
        return Array.isArray(res?.data) ? res.data : [];
    },

    /**
     * Searches active Lab staff accounts eligible for profile creation.
     * Accounts that already have a profile (including archived ones) are flagged via `hasProfile`.
     *
     * @param {{ search?: string, page?: number, pageSize?: number }} [params]
     * @returns {Promise<{ items: Array<{ id: string, fullName: string, username: string, hasProfile: boolean }>, total: number }>}
     */
    async getEligibleAccounts(params = {}) {
        const cleanParams = {
            page: params.page || 1,
            pageSize: params.pageSize || 50
        };
        if (params.search?.trim()) cleanParams.search = params.search.trim();

        const res = await api.get('/lab-profiles/accounts', { params: cleanParams });
        const data = res?.data || {};
        return {
            items: Array.isArray(data.items) ? data.items : [],
            total: Number(data.total ?? 0)
        };
    },

    /**
     * Creates a new professional profile for an existing active Lab account (Admin only).
     *
     * @param {{ accountId: string, fullName: string, qualification: string, assignedRoom: string, reason: string }} payload
     * @returns {Promise<object>} Created profile DTO.
     */
    async create(payload) {
        const res = await api.post('/lab-profiles', payload);
        return res?.data;
    },

    /**
     * Updates professional details for an existing Lab profile using optimistic concurrency (Admin only).
     *
     * @param {string} id - Linked account ID.
     * @param {{ fullName: string, qualification: string, assignedRoom: string, reason: string, expectedRevision: number }} payload
     * @returns {Promise<object>} Updated profile DTO.
     */
    async update(id, payload) {
        const res = await api.put(`/lab-profiles/${encodeURIComponent(id)}`, payload);
        return res?.data;
    },

    /**
     * Soft-deletes (archives) a Lab profile with audit reason and optimistic concurrency check (Admin only).
     * Blocked by backend if the staff member still has active or upcoming shift assignments.
     *
     * @param {string} id - Linked account ID.
     * @param {{ expectedRevision: number, reason: string }} payload
     * @returns {Promise<void>}
     */
    async remove(id, payload) {
        await api.delete(`/lab-profiles/${encodeURIComponent(id)}`, { data: payload });
    }
};
