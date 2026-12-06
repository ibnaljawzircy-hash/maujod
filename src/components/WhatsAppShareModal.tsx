import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, X } from 'lucide-react';
import type { LostItem } from '../types';
import {
  buildWhatsAppAnnouncement,
  buildWhatsAppHref,
} from '../utils/validation';

interface WhatsAppShareModalProps {
  item: LostItem | null;
  onClose: () => void;
}

export function WhatsAppShareModal({ item, onClose }: WhatsAppShareModalProps) {
  const [recipientPhone, setRecipientPhone] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (item) {
      setMessage(buildWhatsAppAnnouncement(item));
      setRecipientPhone('');
      setCopied(false);
    }
  }, [item]);

  if (!item) return null;

  const whatsappHref = buildWhatsAppHref(message, recipientPhone);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-share-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92dvh] overflow-y-auto shadow-lg">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="wa-share-title" className="text-lg font-bold text-slate-900">
              إرسال إعلان المفقود عبر واتساب
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {item.title} · <span className="font-mono">{item.referenceCode}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label
              htmlFor="wa-recipient-phone"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              رقم جوال ولي الأمر (اختياري)
            </label>
            <input
              id="wa-recipient-phone"
              type="tel"
              dir="ltr"
              placeholder="0551234567 — اتركه فارغاً للإرسال لمجموعة أولياء الأمور"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-700"
            />
            <p className="text-xs text-slate-500 mt-1">
              اترك الحقل فارغاً لاختيار مجموعة واتساب لأولياء الأمور أو قائمة البث مباشرة.
            </p>
          </div>

          <div>
            <label
              htmlFor="wa-message-body"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              نص إعلان واتساب (قابل للتعديل)
            </label>
            <textarea
              id="wa-message-body"
              rows={9}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3.5 py-3 text-sm leading-relaxed bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-700"
            />
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handleCopy}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-700" />
                  <span>تم نسخ نص الإعلان</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>نسخ النص</span>
                </>
              )}
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>فتح واتساب وإرسال الإعلان</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
