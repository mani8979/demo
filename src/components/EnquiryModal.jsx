import { useState } from 'react';
import { X, CheckCircle2, PhoneCall, Info } from 'lucide-react';
import { formatINR, formatAreaSqYards, getStatusMeta } from '../utils/formatters';

/**
 * Frontend-only Demo Enquiry Modal.
 */
export function EnquiryModal({ plot, onClose }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState(
    plot
      ? `Hi, I am interested in Plot ${plot.plotNumber} (${formatAreaSqYards(plot.areaSqYards)}, ${plot.facing} facing). Please share plot layout details.`
      : ''
  );
  const [submitted, setSubmitted] = useState(false);

  if (!plot) return null;
  const statusMeta = getStatusMeta(plot.status);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Enquiry for Plot ${plot.plotNumber}`}
      onWheel={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm"
    >
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-emerald-900/10 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-emerald-50/60 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Plot {plot.plotNumber} Enquiry
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {formatAreaSqYards(plot.areaSqYards)} • {formatINR(plot.priceINR)} • {statusMeta.label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close enquiry modal"
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <h4 className="font-display text-lg font-bold text-slate-900">
                Demo Enquiry Recorded
              </h4>
              <p className="text-sm text-slate-600 mt-1">
                Thank you, <span className="font-semibold text-slate-800">{name || 'Guest'}</span>.
                Your enquiry for <span className="font-semibold text-emerald-700">Plot {plot.plotNumber}</span> was simulated locally.
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-left text-xs text-amber-900 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>Frontend-only demo: no data was transmitted to a server.</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition"
            >
              Back to Venture Map
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-3.5">
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3 py-2 text-[11px] text-emerald-900 flex items-center gap-2">
              <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Frontend Demo Mode — Enquiries are simulated locally.</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Test Buyer"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Enquiry Message
              </label>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 resize-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-4 rounded-2xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold text-sm transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-[1.5] py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition"
              >
                <PhoneCall className="w-4 h-4" />
                Submit Demo Enquiry
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
