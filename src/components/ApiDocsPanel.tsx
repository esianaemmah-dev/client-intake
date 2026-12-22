import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import type { OverviewResponse } from '../types';

interface ApiDocsPanelProps {
  overview: OverviewResponse;
}

export function ApiDocsPanel({ overview }: ApiDocsPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const snippets = [
    {
      id: 'menu',
      title: '1. Deterministic Menu (0 LLM Tokens)',
      cmd: `curl -s -X POST ${origin}/test-intake \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"+256700111222","message":"hi"}'`,
    },
    {
      id: 'freeform',
      title: '2. Free-Form Booking (LLM Fallback Chain -> Deterministic Slot Check)',
      cmd: `curl -s -X POST ${origin}/test-intake \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"+256700111222","client_name":"Amina Nakato","message":"I need a dental checkup tomorrow at 10am"}'`,
    },
    {
      id: 'direct',
      title: '3. Direct Booking Command (0 LLM Tokens)',
      cmd: `curl -s -X POST ${origin}/test-intake \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"+256700111222","client_name":"Amina Nakato","message":"book dental_checkup ${overview.open_slots[0] || '2026-12-23 10:00'}"}'`,
    },
    {
      id: 'bookings',
      title: '4. Inspect Scheduled Bookings',
      cmd: `curl -s ${origin}/bookings`,
    },
  ];

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <section className="lg:col-span-8 bg-gradient-to-b from-white to-slate-50/40 border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Local Curl & Webhook Reference
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Test client intake locally without Meta credentials using POST /test-intake
          </p>
        </div>

        <div className="space-y-4">
          {snippets.map((item) => (
            <div key={item.id} className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 bg-gradient-to-r from-slate-50 via-slate-50 to-teal-50/30 border-b border-slate-200 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800">{item.title}</span>
                <button
                  type="button"
                  onClick={() => void handleCopy(item.id, item.cmd)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  {copiedKey === item.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span className="bg-gradient-to-r from-emerald-700 to-teal-700 bg-clip-text text-transparent">
                        Copied
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-slate-800 bg-gradient-to-b from-white to-slate-50/30 overflow-x-auto leading-relaxed">
                {item.cmd}
              </pre>
            </div>
          ))}
        </div>
      </section>

      <aside className="lg:col-span-4 space-y-6">
        <div className="bg-gradient-to-b from-white to-teal-50/20 border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Runtime Integrations
          </h3>
          <dl className="mt-3 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">WhatsApp Cloud API</dt>
              <dd className="font-mono text-xs text-slate-900">
                {overview.whatsapp.graph_version} ({overview.whatsapp.mode})
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">1. Gemini 3.5 Flash-Lite</dt>
              <dd
                className={`text-xs font-semibold ${
                  overview.llm_providers.gemini
                    ? 'bg-gradient-to-r from-emerald-700 to-teal-700 bg-clip-text text-transparent'
                    : 'text-slate-500'
                }`}
              >
                {overview.llm_providers.gemini ? 'Configured' : 'Not set'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">2. Groq openai/gpt-oss-20b</dt>
              <dd
                className={`text-xs font-semibold ${
                  overview.llm_providers.groq
                    ? 'bg-gradient-to-r from-emerald-700 to-teal-700 bg-clip-text text-transparent'
                    : 'text-slate-500'
                }`}
              >
                {overview.llm_providers.groq ? 'Configured' : 'Not set'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">3. OpenRouter openrouter/free</dt>
              <dd
                className={`text-xs font-semibold ${
                  overview.llm_providers.openrouter
                    ? 'bg-gradient-to-r from-emerald-700 to-teal-700 bg-clip-text text-transparent'
                    : 'text-slate-500'
                }`}
              >
                {overview.llm_providers.openrouter ? 'Configured' : 'Not set'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-gradient-to-b from-white to-slate-50/50 border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Express Endpoints
          </h3>
          <ul className="mt-3 space-y-2 text-xs font-mono text-slate-700">
            <li>GET /webhook — Meta verification</li>
            <li>POST /webhook — Cloud API receiver</li>
            <li>POST /test-intake — Local test runner</li>
            <li>GET /bookings — JSON schedule list</li>
            <li>PATCH /bookings/:id — Cancel/reschedule</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
