import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { BookingsResponse, OverviewResponse } from './types';
import { IntakeSimulator } from './components/IntakeSimulator';
import { BookingsTable } from './components/BookingsTable';
import { ConfigPanel } from './components/ConfigPanel';
import { ApiDocsPanel } from './components/ApiDocsPanel';

type ActiveTab = 'simulator' | 'bookings' | 'config' | 'api';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('simulator');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [bookingsData, setBookingsData] = useState<BookingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [overviewRes, bookingsRes] = await Promise.all([
        fetch('/api/overview'),
        fetch('/bookings'),
      ]);

      if (!overviewRes.ok || !bookingsRes.ok) {
        throw new Error('Failed to load server state.');
      }

      const [overviewJson, bookingsJson]: [OverviewResponse, BookingsResponse] =
        await Promise.all([overviewRes.json(), bookingsRes.json()]);

      setOverview(overviewJson);
      setBookingsData(bookingsJson);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach backend server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const confirmedCount =
    bookingsData?.bookings.filter((b) => b.status === 'confirmed').length ?? 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/30 to-emerald-50/40 text-slate-900">
      {/* Three-Zone Top Navigation Bar */}
      <header className="bg-gradient-to-r from-white via-slate-50/90 to-teal-50/40 border-b border-slate-200/80">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 md:gap-8">
          <a
            href="/"
            className="text-lg font-bold tracking-tight bg-gradient-to-r from-teal-900 via-teal-700 to-emerald-700 bg-clip-text text-transparent font-display whitespace-nowrap shrink-0"
          >
            client-intake-bot
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className={`relative text-sm font-medium py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'simulator'
                  ? 'text-slate-900 after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-gradient-to-r after:from-teal-800 after:to-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Intake Simulator
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className={`relative text-sm font-medium py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'bookings'
                  ? 'text-slate-900 after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-gradient-to-r after:from-teal-800 after:to-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bookings ({confirmedCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              className={`relative text-sm font-medium py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'config'
                  ? 'text-slate-900 after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-gradient-to-r after:from-teal-800 after:to-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Clinic Config
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('api')}
              className={`relative text-sm font-medium py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'api'
                  ? 'text-slate-900 after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-gradient-to-r after:from-teal-800 after:to-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              API & Curl
            </button>
          </nav>

          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-gradient-to-r from-teal-800 via-teal-700 to-emerald-700 hover:from-teal-900 hover:via-teal-800 hover:to-emerald-800 rounded-lg transition-all whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh Data
          </button>
        </div>

        {/* Mobile Secondary Tab Bar */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-100 bg-gradient-to-r from-white to-slate-50/80 px-4 py-2 flex items-center gap-5 overflow-x-auto"
        >
          <button
            type="button"
            onClick={() => setActiveTab('simulator')}
            className={`relative text-xs font-medium py-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'simulator'
                ? 'text-slate-900 after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-gradient-to-r after:from-teal-800 after:to-emerald-600'
                : 'text-slate-600'
            }`}
          >
            Simulator
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bookings')}
            className={`relative text-xs font-medium py-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'bookings'
                ? 'text-slate-900 after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-gradient-to-r after:from-teal-800 after:to-emerald-600'
                : 'text-slate-600'
            }`}
          >
            Bookings ({confirmedCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`relative text-xs font-medium py-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'config'
                ? 'text-slate-900 after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-gradient-to-r after:from-teal-800 after:to-emerald-600'
                : 'text-slate-600'
            }`}
          >
            Config
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('api')}
            className={`relative text-xs font-medium py-1.5 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'api'
                ? 'text-slate-900 after:content-[""] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-gradient-to-r after:from-teal-800 after:to-emerald-600'
                : 'text-slate-600'
            }`}
          >
            API & Curl
          </button>
        </nav>
      </header>

      <main className="max-w-[1200px] mx-auto px-6 py-8">
        {/* Clean Page Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-slate-900 via-slate-800 to-teal-900 bg-clip-text text-transparent text-balance">
              {overview?.config.business_name || 'WhatsApp Client Intake Console'}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {overview
                ? `${overview.config.location} · Graph API ${overview.whatsapp.graph_version} · ${overview.open_slots.length} open slots`
                : 'Loading clinic configuration and booking schedule...'}
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 px-4 py-3 bg-gradient-to-r from-red-50 to-rose-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-center justify-between gap-4"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="text-xs font-medium underline whitespace-nowrap shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {loading && !overview ? (
          <div className="bg-gradient-to-b from-white to-slate-50 border border-slate-200 rounded-xl p-8 space-y-4" aria-busy="true">
            <div className="h-6 w-64 bg-gradient-to-r from-slate-100 to-slate-200 rounded animate-pulse" />
            <div className="h-40 bg-gradient-to-r from-slate-100 to-slate-200 rounded animate-pulse" />
          </div>
        ) : overview && bookingsData ? (
          <>
            {activeTab === 'simulator' && (
              <IntakeSimulator
                config={overview.config}
                openSlots={bookingsData.available_slots}
                whatsappMode={overview.whatsapp.mode}
                onBookingMutated={() => void loadData()}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'bookings' && (
              <BookingsTable
                bookings={bookingsData.bookings}
                openSlots={bookingsData.available_slots}
                currency={bookingsData.currency}
                loading={loading}
                onRefresh={() => void loadData()}
                onGoToSimulator={() => setActiveTab('simulator')}
              />
            )}

            {activeTab === 'config' && (
              <ConfigPanel
                config={overview.config}
                openSlots={bookingsData.available_slots}
              />
            )}

            {activeTab === 'api' && <ApiDocsPanel overview={overview} />}
          </>
        ) : null}
      </main>
    </div>
  );
}
