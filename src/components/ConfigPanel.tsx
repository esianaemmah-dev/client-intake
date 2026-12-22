import React from 'react';
import type { ClinicConfig } from '../types';

interface ConfigPanelProps {
  config: ClinicConfig;
  openSlots: string[];
}

export function ConfigPanel({ config, openSlots }: ConfigPanelProps) {
  const openSet = new Set(openSlots);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <section className="lg:col-span-7 bg-gradient-to-b from-white to-slate-50/40 border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-white via-slate-50/70 to-teal-50/30 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Service Menu & Fees
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Loaded from clients/demo_clinic.json · Used by deterministic Option 1 & LLM intake
          </p>
        </div>

        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-gradient-to-r from-slate-50 to-teal-50/30 text-xs font-medium text-slate-600">
              <th className="py-3 px-6">Service ID</th>
              <th className="py-3 px-4">Service Name</th>
              <th className="py-3 px-4 text-right">Duration</th>
              <th className="py-3 px-6 text-right">Fee ({config.currency})</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {config.services.map((svc) => (
              <tr key={svc.id} className="hover:bg-gradient-to-r hover:from-slate-50/70 hover:to-teal-50/20 transition-colors">
                <td className="py-3 px-6 font-mono text-xs text-slate-700">{svc.id}</td>
                <td className="py-3 px-4 font-medium text-slate-900">{svc.name}</td>
                <td className="py-3 px-4 text-right text-slate-600 tabular-nums">
                  {svc.duration_min} min
                </td>
                <td className="py-3 px-6 text-right font-mono text-slate-900 tabular-nums">
                  {svc.fee_ugx.toLocaleString('en-US')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="lg:col-span-5 space-y-6">
        <div className="bg-gradient-to-b from-white to-slate-50/50 border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Working Hours ({config.timezone})
          </h3>
          <dl className="mt-3 space-y-2 text-sm">
            {Object.entries(config.working_hours).map(([day, hours]) => (
              <div key={day} className="flex items-center justify-between">
                <dt className="capitalize text-slate-600">{day}</dt>
                <dd className="font-mono text-xs text-slate-900 tabular-nums">{hours}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="bg-gradient-to-b from-white to-teal-50/20 border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Configured Schedule Slots
          </h3>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {config.available_slots.map((slot) => {
              const isOpen = openSet.has(slot);
              return (
                <div
                  key={slot}
                  className={`px-3 py-2 border rounded-lg flex items-center justify-between text-xs ${
                    isOpen
                      ? 'border-teal-200/70 bg-gradient-to-r from-white to-emerald-50/50'
                      : 'border-slate-200 bg-gradient-to-r from-slate-50 to-slate-100/60'
                  }`}
                >
                  <span className="font-mono text-slate-800 tabular-nums">{slot}</span>
                  <span
                    className={
                      isOpen
                        ? 'font-semibold bg-gradient-to-r from-emerald-700 to-teal-700 bg-clip-text text-transparent'
                        : 'text-slate-400'
                    }
                  >
                    {isOpen ? 'Open' : 'Booked'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
