import React, { useEffect, useState } from 'react';
import { CheckCircle2, LogOut, Phone, X } from 'lucide-react';
import { useMojo } from '../context/MojoContext';
import { toWesternDigits } from '../utils/validation';

interface PhoneLoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  subtitle?: string;
}

export function PhoneLoginModal({
  open,
  onClose,
  onSuccess,
  subtitle,
}: PhoneLoginModalProps) {
  const { phoneAuthenticated, verifySchoolPhone, signOutPhone } = useMojo();
  const [digits, setDigits] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setDigits('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  function handleDigitsChange(raw: string) {
    let cleaned = toWesternDigits(raw).replace(/\D/g, '');
    if (cleaned.startsWith('00966')) cleaned = cleaned.slice(5);
    else if (cleaned.startsWith('966')) cleaned = cleaned.slice(3);
    if (cleaned.startsWith('0')) cleaned = cleaned.slice(1);
    setDigits(cleaned.slice(0, 9));
    if (error) setError('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!/^5[0-9]{8}$/.test(digits)) {
      setError('يرجى إدخال 9 أرقام تبدأ بالرقم 5 بعد مفتاح 966 (مثال: 504362663).');
      return;
    }

    setSubmitting(true);
    try {
      await verifySchoolPhone(digits);
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'رقم الجوال غير مسجل في قائمة المدرسة.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-login-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[92dvh] overflow-y-auto shadow-lg">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="phone-login-title" className="text-lg font-bold text-slate-900">
              {phoneAuthenticated
                ? 'حالة تسجيل الدخول'
                : 'الدخول برقم الجوال المعتمد في المدرسة'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {subtitle ??
                'أدخل رقم الجوال المستخدم في مدرسة ابن الجوزي للموهوبين للتواصل.'}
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

        {phoneAuthenticated ? (
          <div className="p-6 space-y-5 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#103576]/10 text-[#103576] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">
                تم التحقق من رقم الجوال بنجاح
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                يمكنك الآن اختيار القطعة المفقودة وإرسال طلب الاستلام مباشرة إلى إدارة المدرسة.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors cursor-pointer"
              >
                متابعة التصفح
              </button>
              <button
                type="button"
                onClick={() => {
                  signOutPhone();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div>
              <label
                htmlFor="mojo-phone-digits"
                className="block text-sm font-medium text-slate-700 mb-2"
              >
                رقم الجوال المستخدم في المدرسة للتواصل
              </label>

              {/* Fixed 966 Prefix + 9-digit input */}
              <div
                dir="ltr"
                className="flex items-stretch rounded-lg border border-slate-300 overflow-hidden bg-white focus-within:ring-2 focus-within:ring-[#103576]/25 focus-within:border-[#103576]"
              >
                <span
                  aria-label="مفتاح الدولة 966 ثابت"
                  className="inline-flex items-center gap-1.5 px-3.5 bg-slate-100 border-r border-slate-300 text-sm font-mono font-semibold text-slate-700 select-none shrink-0"
                >
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>966</span>
                </span>
                <input
                  id="mojo-phone-digits"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  required
                  maxLength={9}
                  placeholder="5XXXXXXXX"
                  value={digits}
                  onChange={(e) => handleDigitsChange(e.target.value)}
                  className="flex-1 px-3.5 py-3 text-base font-mono tabular-nums tracking-wider text-left text-slate-900 bg-white focus:outline-none"
                />
              </div>

              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                أدخل الأرقام التسعة بعد المفتاح الثابت <span className="font-mono font-medium">966</span> (تبدأ بالرقم <span className="font-mono font-medium">5</span>). حفاظاً على الخصوصية لا تُعرض أي بيانات شخصية بعد الدخول.
              </p>
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 leading-relaxed">
                {error}
              </p>
            )}

            <div className="pt-1 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting || digits.length < 9}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {submitting ? 'جارٍ التحقق...' : 'دخول برقم الجوال'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
