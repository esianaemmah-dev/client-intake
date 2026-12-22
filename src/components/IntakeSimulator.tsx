import React, { useState } from 'react';
import { Send, RotateCcw, Calendar, ArrowUpRight } from 'lucide-react';
import type { ChatTurn, ClinicConfig, TestIntakeResult } from '../types';

interface IntakeSimulatorProps {
  config: ClinicConfig;
  openSlots: string[];
  whatsappMode: 'live' | 'dry-run';
  onBookingMutated: () => void;
  onNavigateTab: (tab: 'bookings' | 'config') => void;
}

export function IntakeSimulator({
  config,
  openSlots,
  whatsappMode,
  onBookingMutated,
  onNavigateTab,
}: IntakeSimulatorProps) {
  const [fromPhone, setFromPhone] = useState('+256700111222');
  const [clientName, setClientName] = useState('Amina Nakato');
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome-hint',
      sender: 'bot',
      text: `Ready to test ${config.business_name}. Send "hi", "1", "2", "3", or a free-form request like "I need a dental checkup tomorrow at 10am".`,
      timestamp: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      route: 'system',
    },
  ]);

  const sampleBookCommand = openSlots.length
    ? `book ${config.services[0]?.id || 'dental_checkup'} ${openSlots[0]}`
    : 'book dental_checkup 2026-12-23 10:00';

  async function sendTestMessage(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setError('Enter a message before sending.');
      return;
    }
    if (!fromPhone.trim()) {
      setError('Enter a client WhatsApp phone number.');
      return;
    }

    setError(null);
    setSending(true);

    const nowLabel = new Date().toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      sender: 'client',
      text: trimmed,
      timestamp: nowLabel,
    };

    setTurns((prev) => [...prev, userTurn]);
    setMessageInput('');

    try {
      const res = await fetch('/test-intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: fromPhone.trim(),
          client_name: clientName.trim() || 'Test Client',
          message: trimmed,
        }),
      });

      const data: TestIntakeResult & { error?: string } = await res.json();

      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Request failed with status ${res.status}`);
      }

      const botTurn: ChatTurn = {
        id: `b-${Date.now()}`,
        sender: 'bot',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        route: data.route,
        llmProvider: data.llm_provider,
        dryRun: data.whatsapp_result?.dryRun,
        ownerNotified: Boolean(data.owner_notification?.ok),
        bookingId: data.booking?.id,
      };

      setTurns((prev) => [...prev, botTurn]);

      if (data.booking) {
        onBookingMutated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to test intake');
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendTestMessage(messageInput);
  }

  function handleReset() {
    setError(null);
    setTurns([
      {
        id: `welcome-${Date.now()}`,
        sender: 'bot',
        text: `Thread cleared. Test ${config.business_name} intake via POST /test-intake.`,
        timestamp: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        route: 'system',
      },
    ]);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main WhatsApp Intake Simulator */}
      <section className="lg:col-span-8 bg-gradient-to-b from-white to-slate-50/40 border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-white via-slate-50/70 to-teal-50/30 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              WhatsApp Intake Simulator
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              POST /test-intake · Mode: {whatsappMode === 'live' ? 'Live Graph API v27.0' : 'Console DRY-RUN'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-gradient-to-b from-slate-100 to-slate-200/70 hover:from-slate-200/80 hover:to-slate-200 rounded-lg transition-all whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Clear Thread
          </button>
        </div>

        {/* Sender Identity Inputs */}
        <div className="px-6 py-3 bg-gradient-to-r from-slate-50 via-slate-50/80 to-teal-50/30 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="client-phone" className="block text-xs font-medium text-slate-700 mb-1">
              Client WhatsApp Number
            </label>
            <input
              id="client-phone"
              type="text"
              value={fromPhone}
              onChange={(e) => setFromPhone(e.target.value)}
              placeholder="+256700111222"
              className="w-full px-3 py-2 text-sm font-mono bg-gradient-to-b from-white to-slate-50/40 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label htmlFor="client-name" className="block text-xs font-medium text-slate-700 mb-1">
              Client Name
            </label>
            <input
              id="client-name"
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Amina Nakato"
              className="w-full px-3 py-2 text-sm bg-gradient-to-b from-white to-slate-50/40 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
        </div>

        {/* Conversation Transcript */}
        <div
          className="px-6 py-5 space-y-4 min-h-[340px] max-h-[440px] overflow-y-auto bg-gradient-to-b from-slate-50/70 via-white/60 to-teal-50/25"
          data-testid="chat-transcript"
        >
          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${turn.sender === 'client' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                  turn.sender === 'client'
                    ? 'bg-gradient-to-br from-teal-800 via-teal-700 to-emerald-700 text-white'
                    : 'bg-gradient-to-br from-white to-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {turn.text}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                <span>{turn.sender === 'client' ? clientName || fromPhone : 'Bot'}</span>
                <span aria-hidden="true">·</span>
                <span>{turn.timestamp}</span>
                {turn.route && turn.route !== 'system' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-600">{turn.route}</span>
                  </>
                )}
                {turn.llmProvider ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Parser: {turn.llmProvider}</span>
                  </>
                ) : turn.route && turn.route.startsWith('deterministic') ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>0 LLM tokens</span>
                  </>
                ) : null}
                {turn.ownerNotified && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="bg-gradient-to-r from-teal-800 to-emerald-700 bg-clip-text text-transparent font-medium">
                      Owner notified
                    </span>
                  </>
                )}
                {turn.bookingId && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('bookings')}
                      className="bg-gradient-to-r from-teal-800 to-emerald-700 bg-clip-text text-transparent hover:underline font-mono font-medium"
                    >
                      Inspect {turn.bookingId}
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Quick Prompts Toolbar */}
        <div className="px-6 py-3 bg-gradient-to-r from-white to-slate-50/50 border-t border-slate-200">
          <p className="text-xs font-medium text-slate-600 mb-2">Quick Test Prompts</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendTestMessage('hi')}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-gradient-to-b from-slate-100 to-slate-200/70 hover:from-slate-200/80 hover:to-slate-200 rounded-md transition-all whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              hi (Menu)
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendTestMessage('1')}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-gradient-to-b from-slate-100 to-slate-200/70 hover:from-slate-200/80 hover:to-slate-200 rounded-md transition-all whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              1 · Services
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendTestMessage('2')}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-gradient-to-b from-slate-100 to-slate-200/70 hover:from-slate-200/80 hover:to-slate-200 rounded-md transition-all whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              2 · Slots
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendTestMessage('3')}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-gradient-to-b from-slate-100 to-slate-200/70 hover:from-slate-200/80 hover:to-slate-200 rounded-md transition-all whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              3 · Reception
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendTestMessage('I need a dental checkup tomorrow at 10am')}
              className="px-2.5 py-1.5 text-xs font-medium text-teal-900 bg-gradient-to-r from-teal-50 via-emerald-50 to-cyan-50 hover:from-teal-100 hover:to-emerald-100 border border-teal-200 rounded-md transition-all whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              LLM Booking
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendTestMessage(sampleBookCommand)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-gradient-to-b from-slate-100 to-slate-200/70 hover:from-slate-200/80 hover:to-slate-200 rounded-md transition-all whitespace-nowrap shrink-0 disabled:opacity-50 font-mono"
            >
              Direct Book
            </button>
          </div>
        </div>

        {/* Message Composer */}
        <form onSubmit={handleFormSubmit} className="px-6 py-4 bg-gradient-to-r from-white to-slate-50/40 border-t border-slate-200">
          {error && (
            <p role="alert" className="text-xs text-red-700 mb-2">
              {error}
            </p>
          )}
          <div className="flex items-center gap-3">
            <label htmlFor="intake-message" className="sr-only">
              WhatsApp message text
            </label>
            <input
              id="intake-message"
              type="text"
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder='Type a message (e.g. "1", "I need teeth cleaning tomorrow at 9am")'
              className="flex-1 px-3.5 py-2.5 text-sm bg-gradient-to-b from-white to-slate-50/40 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-gradient-to-r from-teal-800 via-teal-700 to-emerald-700 hover:from-teal-900 hover:via-teal-800 hover:to-emerald-800 rounded-lg transition-all whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              {sending ? 'Sending...' : 'Send Message'}
            </button>
          </div>
        </form>
      </section>

      {/* Right Rail: Clinic Snapshot & Open Slots */}
      <aside className="lg:col-span-4 space-y-6">
        <div className="bg-gradient-to-b from-white to-slate-50/50 border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">Open Schedule Slots</h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {openSlots.length} open
            </span>
          </div>

          {openSlots.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              All configured slots are currently booked. Cancel or reschedule an appointment in Bookings to reopen a slot.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 mt-1">
              {openSlots.slice(0, 6).map((slot) => (
                <li key={slot} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-mono text-slate-800 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    {slot}
                  </span>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      void sendTestMessage(
                        `book ${config.services[0]?.id || 'dental_checkup'} ${slot}`
                      )
                    }
                    className="text-xs font-semibold bg-gradient-to-r from-teal-800 to-emerald-700 bg-clip-text text-transparent hover:underline whitespace-nowrap shrink-0"
                  >
                    Book slot
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={() => onNavigateTab('bookings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              Inspect GET /bookings
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('config')}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              View clinic config
            </button>
          </div>
        </div>

        <div className="bg-gradient-to-b from-white to-teal-50/20 border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Active Business Profile
          </h3>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Business</dt>
              <dd className="font-medium text-slate-900 text-right">{config.business_name}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Currency</dt>
              <dd className="font-mono text-slate-900">{config.currency}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Owner Alert</dt>
              <dd className="font-mono text-slate-900 tabular-nums">{config.owner_phone}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Timezone</dt>
              <dd className="text-slate-900">{config.timezone}</dd>
            </div>
          </dl>
        </div>
      </aside>
    </div>
  );
}
