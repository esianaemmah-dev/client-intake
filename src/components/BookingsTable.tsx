import React, { useState } from 'react';
import { CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import type { BookingRecord } from '../types';

interface BookingsTableProps {
  bookings: BookingRecord[];
  openSlots: string[];
  currency: string;
  loading: boolean;
  onRefresh: () => void;
  onGoToSimulator: () => void;
}

export function BookingsTable({
  bookings,
  openSlots,
  currency,
  loading,
  onRefresh,
  onGoToSimulator,
}: BookingsTableProps) {
  const [filter, setFilter] = useState<'all' | 'confirmed' | 'cancelled'>('all');
  const [search, setSearch] = useState('');
  const [rescheduleTarget, setRescheduleTarget] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = bookings.filter((b) => {
    if (filter !== 'all' && b.status !== filter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        b.id.toLowerCase().includes(q) ||
        b.client_name.toLowerCase().includes(q) ||
        b.client_phone.toLowerCase().includes(q) ||
        b.service_name.toLowerCase().includes(q) ||
        b.slot.toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function handleCancel(bookingId: string) {
    setBusyId(bookingId);
    setActionError(null);
    try {
      const res = await fetch(`/bookings/${encodeURIComponent(bookingId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel' }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to cancel booking');
      }
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Cancellation failed');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReschedule(bookingId: string) {
    if (!selectedSlot) return;
    setBusyId(bookingId);
    setActionError(null);
    try {
      const res = await fetch(`/bookings/${encodeURIComponent(bookingId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reschedule', slot: selectedSlot }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to reschedule booking');
      }
      setRescheduleTarget(null);
      setSelectedSlot('');
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Reschedule failed');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="bg-gradient-to-b from-white to-slate-50/40 border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 bg-gradient-to-r from-white via-slate-50/70 to-teal-50/30 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Scheduled Bookings
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Persisted in data/bookings.json · Total: {bookings.length} · Endpoint: GET /bookings
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-gradient-to-r from-slate-100 to-slate-200/70 rounded-lg">
            {(['all', 'confirmed', 'cancelled'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-all capitalize whitespace-nowrap shrink-0 ${
                  filter === tab
                    ? 'bg-gradient-to-b from-white to-slate-50 text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <label htmlFor="bookings-search" className="sr-only">
            Search bookings
          </label>
          <input
            id="bookings-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, ID, service..."
            className="px-3 py-1.5 text-xs bg-gradient-to-b from-white to-slate-50/40 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
          />

          <a
            href="/bookings"
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-gradient-to-b from-slate-100 to-slate-200/70 hover:from-slate-200 hover:to-slate-200 rounded-lg transition-all whitespace-nowrap shrink-0"
          >
            Raw JSON
          </a>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="px-6 py-2.5 bg-gradient-to-r from-red-50 to-rose-50 border-b border-red-200 text-xs text-red-800">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="p-6 space-y-3" aria-busy="true">
          {[1, 2, 3].map((row) => (
            <div key={row} className="h-10 bg-gradient-to-r from-slate-100 to-slate-200/70 rounded animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-6 py-12 text-center bg-gradient-to-b from-white to-slate-50/50">
          <p className="text-sm font-medium text-slate-900">No bookings match this view</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Send a booking request in the Intake Simulator or via POST /test-intake to see confirmed appointments saved to data/bookings.json.
          </p>
          <button
            type="button"
            onClick={onGoToSimulator}
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-gradient-to-r from-teal-800 via-teal-700 to-emerald-700 hover:from-teal-900 hover:to-emerald-800 rounded-lg transition-all whitespace-nowrap shrink-0"
          >
            Open Intake Simulator
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-gradient-to-r from-slate-50 via-slate-50 to-teal-50/30 text-xs font-medium text-slate-600">
                <th className="py-3 px-6">Booking ID</th>
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Appointment Slot</th>
                <th className="py-3 px-4 text-right">Fee ({currency})</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((b) => (
                <tr key={b.id} className="hover:bg-gradient-to-r hover:from-slate-50/70 hover:to-teal-50/20 transition-colors">
                  <td className="py-3 px-6 font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                    {b.id}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{b.client_name}</div>
                    <div className="text-xs font-mono text-slate-500 tabular-nums">{b.client_phone}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-800">
                    <div>{b.service_name}</div>
                    <div className="text-xs text-slate-500 tabular-nums">{b.duration_min} min</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                    {b.slot}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                    {b.fee_ugx.toLocaleString('en-US')}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {b.status === 'confirmed' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        <span className="bg-gradient-to-r from-emerald-700 to-teal-700 bg-clip-text text-transparent">
                          Confirmed
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Cancelled
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-6 text-right whitespace-nowrap">
                    {b.status === 'confirmed' ? (
                      rescheduleTarget === b.id ? (
                        <div className="inline-flex items-center gap-2">
                          <select
                            aria-label={`New slot for ${b.id}`}
                            value={selectedSlot}
                            onChange={(e) => setSelectedSlot(e.target.value)}
                            className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-gradient-to-b from-white to-slate-50 text-slate-900"
                          >
                            <option value="">Pick open slot</option>
                            {openSlots.map((slot) => (
                              <option key={slot} value={slot}>
                                {slot}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!selectedSlot || busyId === b.id}
                            onClick={() => void handleReschedule(b.id)}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-gradient-to-r from-teal-800 to-emerald-700 hover:from-teal-900 hover:to-emerald-800 rounded disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleTarget(null);
                              setSelectedSlot('');
                            }}
                            className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                          >
                            Close
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            disabled={busyId === b.id || openSlots.length === 0}
                            onClick={() => {
                              setRescheduleTarget(b.id);
                              setSelectedSlot(openSlots[0] || '');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 disabled:opacity-40"
                          >
                            <RefreshCw className="w-3 h-3" aria-hidden="true" />
                            Reschedule
                          </button>
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => void handleCancel(b.id)}
                            className="text-xs font-semibold bg-gradient-to-r from-red-700 to-rose-600 bg-clip-text text-transparent hover:from-red-800 hover:to-rose-700 disabled:opacity-40"
                          >
                            Cancel
                          </button>
                        </div>
                      )
                    ) : (
                      <span className="text-xs text-slate-400">No actions</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
