import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  X,
} from 'lucide-react';
import { useMojo } from '../context/MojoContext';
import {
  CATEGORY_LABELS,
  getItemImages,
  ITEM_STATUS_LABELS,
  type LostItem,
} from '../types';
import { ItemPhotoGallery } from './ItemImage';

interface ItemDetailModalProps {
  item: LostItem | null;
  onClose: () => void;
  onRequestPhoneLogin: () => void;
  onShareWhatsApp: (item: LostItem) => void;
}

export function ItemDetailModal({
  item,
  onClose,
  onRequestPhoneLogin,
  onShareWhatsApp,
}: ItemDetailModalProps) {
  const { phoneAuthenticated, myClaims, submitClaimRequest } = useMojo();

  const [verificationNote, setVerificationNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (item) {
      setVerificationNote('');
      setError('');
      setSubmitted(false);
    }
  }, [item]);

  if (!item) return null;

  const isMyClaim = myClaims.some(
    (c) => c.itemId === item.id && (c.status === 'pending' || c.status === 'received'),
  );

  async function handleClaimSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError('');
    setSubmitting(true);
    try {
      await submitClaimRequest({
        item,
        verificationNote,
      });
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'تعذر إرسال طلب الاستلام، يرجى المحاولة مجدداً.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-detail-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92dvh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs text-slate-500 min-w-0">
            <span className="font-mono font-medium text-slate-700">{item.referenceCode}</span>
            <span aria-hidden="true">·</span>
            <span>{CATEGORY_LABELS[item.category]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{item.foundDate}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 shrink-0 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Image & Details Side */}
          <div className="lg:col-span-6 p-4 sm:p-6 border-b lg:border-b-0 lg:border-l border-slate-200 flex flex-col gap-4 sm:gap-5">
            <div className="w-full rounded-lg overflow-hidden">
              <ItemPhotoGallery
                images={getItemImages(item)}
                alt={item.title}
                category={item.category}
                className="[&>button]:rounded-lg [&>button]:border [&>button]:border-slate-200/70"
                showThumbnails
                showHint
              />
            </div>

            <div>
              <h2 id="item-detail-title" className="text-xl font-bold text-slate-900 leading-snug">
                {item.title}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-slate-400" />
                  <span>{item.foundLocation}</span>
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  |
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    item.status === 'available'
                      ? 'text-[#103576]'
                      : item.status === 'claimed'
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {item.status === 'received' ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Clock className="w-4 h-4" />
                  )}
                  <span>{ITEM_STATUS_LABELS[item.status]}</span>
                </span>
              </div>
              {item.status === 'received' && item.handedOverTo && (
                <p className="mt-2 text-sm text-slate-700">
                  <span className="text-slate-500">الطالب المستلم:</span>{' '}
                  <strong className="text-slate-900">{item.handedOverTo}</strong>
                </p>
              )}
              {item.description && (
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  {item.description}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onShareWhatsApp(item)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#15803D] bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200/80 rounded-lg transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>إرسال الإعلان عن هذه القطعة عبر واتساب</span>
              </button>
            </div>
          </div>

          {/* Contiguous Pickup Claim Module */}
          <div className="lg:col-span-6 p-6 flex flex-col justify-between bg-[#F8F9FA]/60">
            {submitted ? (
              <div className="my-auto py-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-[#103576]/10 text-[#103576] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  تم إرسال طلب الاستلام بنجاح
                </h3>
                <p className="text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
                  وصل طلب استلام القطعة{' '}
                  <span className="font-mono font-medium">{item.referenceCode}</span> إلى إدارة
                  المدرسة. يرجى مراجعة مكتب المفقودات للاستلام، وبعد التسليم سيتم تحديث الحالة إلى
                  «تم الاستلام».
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors cursor-pointer"
                  >
                    العودة لقائمة المفقودات
                  </button>
                </div>
              </div>
            ) : item.status === 'received' ? (
              <div className="my-auto py-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-xl bg-emerald-100/80 text-emerald-700 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">تم التسليم</h3>
                {item.handedOverTo ? (
                  <p className="text-base font-semibold text-[#103576]">
                    {item.handedOverTo}
                  </p>
                ) : null}
                <p className="text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
                  قامت إدارة المدرسة بتسليم هذه القطعة إلى صاحبها وإغلاق الإعلان بنجاح.
                </p>
              </div>
            ) : item.status === 'claimed' ? (
              <div className="my-auto py-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-xl bg-amber-100/80 text-amber-800 flex items-center justify-center mx-auto">
                  <Clock className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  {isMyClaim ? 'طلب الاستلام الخاص بك قيد المراجعة' : 'القطعة قيد طلب الاستلام حالياً'}
                </h3>
                <p className="text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
                  {isMyClaim
                    ? 'لقد قمت بتقديم طلب استلام لهذه القطعة. يرجى التوجه لمكتب المفقودات بالمدرسة، وبعد التسليم سيتم تحديث الحالة إلى «تم الاستلام».'
                    : 'سبق وأن تم تقديم طلب استلام لهذه القطعة، وبانتظار التحقق والتسليم من مكتب الإدارة.'}
                </p>
              </div>
            ) : !phoneAuthenticated ? (
              <div className="my-auto py-6 space-y-5">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    هل هذه القطعة تخص طالبكم؟
                  </h3>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    التصفح متاح لجميع الزائرين، ولتقديم طلب استلام هذه القطعة يرجى الدخول برقم الجوال المستخدم في المدرسة للتواصل.
                  </p>
                </div>

                <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2 text-xs text-slate-600">
                  <p className="font-medium text-slate-800">آلية طلب الاستلام:</p>
                  <p>1. الدخول برقم الجوال المسجل لدى مدرسة ابن الجوزي للموهوبين.</p>
                  <p>2. إرسال طلب استلام القطعة المفقودة مباشرة إلى لوحة الإدارة.</p>
                  <p>3. استلام القطعة من إدارة المدرسة وتحديث حالتها إلى «تم الاستلام».</p>
                </div>

                <button
                  type="button"
                  onClick={onRequestPhoneLogin}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  <span>الدخول برقم الجوال المعتمد في المدرسة</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleClaimSubmit} className="my-auto space-y-5">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">تقديم طلب استلام القطعة</h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    تم التحقق من رقم جوالك المسجل في المدرسة. عند إرسال الطلب ستصل بيانات الطلب مباشرة إلى إدارة المدرسة لتسليم القطعة.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="claim-note"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    علامة مميزة للتحقق من القطعة (اختياري)
                  </label>
                  <textarea
                    id="claim-note"
                    rows={3}
                    maxLength={400}
                    placeholder="مثال: لون داخلي أو ملصق أو علامة تميّز القطعة"
                    value={verificationNote}
                    onChange={(e) => setVerificationNote(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/25 focus:border-[#103576]"
                  />
                </div>

                {error && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full px-5 py-3 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'جارٍ إرسال الطلب...' : 'تأكيد وإرسال طلب الاستلام'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
