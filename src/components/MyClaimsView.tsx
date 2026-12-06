import { CheckCircle2, Clock, LogOut, Phone, XCircle } from 'lucide-react';
import { useMojo } from '../context/MojoContext';
import { CLAIM_STATUS_LABELS } from '../types';

interface MyClaimsViewProps {
  onOpenPhoneLogin: () => void;
  onGoToCatalog: () => void;
}

export function MyClaimsView({ onOpenPhoneLogin, onGoToCatalog }: MyClaimsViewProps) {
  const { phoneAuthenticated, myClaims, signOutPhone } = useMojo();

  if (!phoneAuthenticated) {
    return (
      <section className="max-w-3xl mx-auto py-16 px-4 text-center">
        <div className="bg-white border border-slate-200 rounded-xl p-10 space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#103576] flex items-center justify-center mx-auto">
            <Phone className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">متابعة طلبات الاستلام</h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            أدخل رقم الجوال المستخدم في المدرسة للتواصل لمتابعة حالة طلبات الاستلام التي قمت بإرسالها.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenPhoneLogin}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors cursor-pointer"
            >
              الدخول برقم الجوال المعتمد في المدرسة
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-5xl mx-auto py-12 px-4 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">طلبات الاستلام الخاصة بي</h1>
          <p className="text-sm text-slate-600 mt-1.5">
            قائمة القطع التي قمت بطلب استلامها وحالتها الحالية لدى إدارة المدرسة.
          </p>
        </div>
        <button
          type="button"
          onClick={signOutPhone}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>تسجيل الخروج</span>
        </button>
      </div>

      {myClaims.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
          <p className="text-base font-semibold text-slate-900">لا توجد طلبات استلام مسجلة حتى الآن</p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            تصفح قائمة أدوات الطلاب المفقودة في المدرسة، وعند التعرف على أي قطعة يمكنك تقديم طلب استلام فوري.
          </p>
          <button
            type="button"
            onClick={onGoToCatalog}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors cursor-pointer"
          >
            تصفح المفقودات
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {myClaims.map((claim) => {
            const isReceived = claim.status === 'received';
            const isRejected = claim.status === 'rejected';
            return (
              <div
                key={claim.id}
                className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-700">
                      {claim.itemReferenceCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {claim.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900">{claim.itemTitle}</h2>
                  {claim.verificationNote && (
                    <p className="text-xs text-slate-600">
                      ملاحظة التحقق: {claim.verificationNote}
                    </p>
                  )}
                  {claim.adminNote && (
                    <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-md px-3 py-2 mt-2 inline-block">
                      ملاحظة المدرسة: {claim.adminNote}
                    </p>
                  )}
                </div>

                <div className="shrink-0">
                  <span
                    className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                      isReceived
                        ? 'text-[#103576]'
                        : isRejected
                          ? 'text-slate-500'
                          : 'text-amber-700'
                    }`}
                  >
                    {isReceived ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : isRejected ? (
                      <XCircle className="w-4 h-4" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                    <span>{CLAIM_STATUS_LABELS[claim.status]}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
