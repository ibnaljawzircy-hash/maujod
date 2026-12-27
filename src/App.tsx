import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpLeft,
  CheckCircle2,
  Clock,
  MessageCircle,
  Phone,
  Search,
  Star,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ItemDetailModal } from './components/ItemDetailModal';
import { ItemPhotoGallery } from './components/ItemImage';
import { MyClaimsView } from './components/MyClaimsView';
import { PhoneLoginModal } from './components/PhoneLoginModal';
import { WhatsAppShareModal } from './components/WhatsAppShareModal';
import { MojoProvider, useMojo } from './context/MojoContext';
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
  getItemImages,
  ITEM_STATUS_LABELS,
  type ItemCategory,
  type ItemStatus,
  type LostItem,
} from './types';

type ActiveView = 'home' | 'claims' | 'admin';

function MojoShell() {
  const {
    phoneAuthenticated,
    items,
    itemsLoading,
    heroImageUrl,
    visitCount,
    ratingCount,
    ratingAverage,
    userRating,
    submitStarRating,
  } = useMojo();

  const [view, setView] = useState<ActiveView>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ItemCategory | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<ItemStatus | 'all'>('all');

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [whatsappItem, setWhatsappItem] = useState<LostItem | null>(null);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [phoneModalSubtitle, setPhoneModalSubtitle] = useState<string | undefined>(undefined);
  const [hoverStar, setHoverStar] = useState<number>(0);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingFeedback, setRatingFeedback] = useState('');

  // Open direct item modal if arriving from a shared WhatsApp link (?item=<id>)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linkedItemId = params.get('item');
    if (linkedItemId && items.some((it) => it.id === linkedItemId)) {
      setSelectedItemId(linkedItemId);
    }
  }, [items]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) ?? null,
    [items, selectedItemId],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (selectedStatus !== 'all' && item.status !== selectedStatus) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.foundLocation.toLowerCase().includes(q) ||
        item.referenceCode.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        CATEGORY_LABELS[item.category].toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, selectedCategory, selectedStatus]);

  const stats = useMemo(() => {
    const available = items.filter((i) => i.status === 'available').length;
    const claimed = items.filter((i) => i.status === 'claimed').length;
    const received = items.filter((i) => i.status === 'received').length;
    return { total: items.length, available, claimed, received };
  }, [items]);

  function openCatalogSection() {
    setView('home');
    window.setTimeout(() => {
      document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
    }, 30);
  }

  function openHowItWorksSection() {
    setView('home');
    window.setTimeout(() => {
      document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
    }, 30);
  }

  function handleOpenPhoneModal(subtitle?: string) {
    setPhoneModalSubtitle(subtitle);
    setPhoneModalOpen(true);
  }

  async function handleRatePlatform(stars: number) {
    if (ratingBusy || userRating !== null) return;
    setRatingFeedback('');
    setRatingBusy(true);
    try {
      await submitStarRating(stars);
      setRatingFeedback('شكراً لتقييمك!');
    } catch (err) {
      setRatingFeedback(err instanceof Error ? err.message : 'تعذر تسجيل التقييم.');
    } finally {
      setRatingBusy(false);
    }
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-[#F8F9FA] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-sm border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6 lg:gap-8">
          {/* Zone 1: Platform name with school name beneath */}
          <button
            type="button"
            onClick={() => setView('home')}
            className="flex flex-col items-start text-right leading-tight min-w-0 cursor-pointer"
          >
            <span className="font-display text-base sm:text-xl font-extrabold text-slate-900 truncate">
              منصة موجود
            </span>
            <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 truncate">
              مدرسة ابن الجوزي للموهوبين
            </span>
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <button
              type="button"
              onClick={openCatalogSection}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'home' ? 'text-slate-900 underline underline-offset-8 decoration-[#103576] decoration-2' : ''
              }`}
            >
              المفقودات
            </button>
            <button
              type="button"
              onClick={openHowItWorksSection}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              طريقة الاستلام
            </button>
            <button
              type="button"
              onClick={() => setView('claims')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'claims' ? 'text-slate-900 underline underline-offset-8 decoration-[#103576] decoration-2' : ''
              }`}
            >
              طلباتي
            </button>
            <button
              type="button"
              onClick={() => setView('admin')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'admin' ? 'text-slate-900 underline underline-offset-8 decoration-[#103576] decoration-2' : ''
              }`}
            >
              لوحة الإدارة
            </button>
          </nav>

          {/* Zone 3: Single primary action button */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => handleOpenPhoneModal()}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{phoneAuthenticated ? 'مسجل برقم الجوال' : 'دخول برقم الجوال'}</span>
            </button>
          </div>
        </div>

        {/* Compact mobile navigation row (within 15% mobile sticky cap) */}
        <nav
          aria-label="التنقل على الجوال"
          className="md:hidden border-t border-slate-100 px-2 py-2 grid grid-cols-4 text-center text-xs font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={openCatalogSection}
            className={`py-1 whitespace-nowrap ${view === 'home' ? 'text-[#103576] font-bold' : ''}`}
          >
            المفقودات
          </button>
          <button
            type="button"
            onClick={openHowItWorksSection}
            className="py-1 whitespace-nowrap"
          >
            طريقة الاستلام
          </button>
          <button
            type="button"
            onClick={() => setView('claims')}
            className={`py-1 whitespace-nowrap ${view === 'claims' ? 'text-[#103576] font-bold' : ''}`}
          >
            طلباتي
          </button>
          <button
            type="button"
            onClick={() => setView('admin')}
            className={`py-1 whitespace-nowrap ${view === 'admin' ? 'text-[#103576] font-bold' : ''}`}
          >
            لوحة الإدارة
          </button>
        </nav>
      </header>

      <main className="flex-1">
        {view === 'claims' && (
          <MyClaimsView
            onOpenPhoneLogin={() => handleOpenPhoneModal()}
            onGoToCatalog={openCatalogSection}
          />
        )}

        {view === 'admin' && (
          <AdminDashboard onShareWhatsApp={(item) => setWhatsappItem(item)} />
        )}

        {view === 'home' && (
          <>
            {/* Section 1: Editorial Split Hero */}
            <section className="bg-white border-b border-slate-200/80">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                  <div className="lg:col-span-6 flex flex-col justify-center items-center text-center lg:items-start lg:text-right space-y-4 sm:space-y-5">
                    <div className="space-y-1.5">
                      <h1 className="font-display text-[#8142FF] font-extrabold leading-[1.2] text-[clamp(2rem,5vw,3.5rem)] text-balance">
                        منصة موجود
                      </h1>
                      <p className="font-display text-base sm:text-xl font-bold text-[#103576]">
                        مدرسة ابن الجوزي للموهوبين
                      </p>
                    </div>
                    <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                      منصة مدرسية رقمية متخصصة في حصر وتوثيق المفقودات الطلابية داخل المدرسة — من حقائب وجاكيتات ومستلزمات شخصية — وعرضها بشكل منظم لتسهيل التعرف عليها. تتيح المنصة إشعار أولياء الأمور مباشرة عبر الواتساب، وتقديم طلب استلام إلكتروني برقم الجوال لضمان عودة المفقودات لأصحابها بكل يسر وموثوقية.
                    </p>
                    <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 sm:gap-4 pt-1 sm:pt-2">
                      <button
                        type="button"
                        onClick={openCatalogSection}
                        className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>تصفح المفقودات الآن</span>
                        <ArrowUpLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setView('admin')}
                        className="px-5 py-3 text-sm font-medium text-slate-700 hover:text-slate-900 bg-slate-100 sm:bg-transparent hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        إدارة المدرسة ونشر قطعة
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-6 flex flex-col gap-3">
                    {/* Star-only platform rating bar positioned right above Hero image */}
                    <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-4 py-2.5 bg-[#F8F9FA] border border-slate-200/80 rounded-xl">
                      <div className="flex items-center gap-2.5 sm:gap-3">
                        <span className="text-xs font-bold text-slate-800 whitespace-nowrap">
                          قيّم المنصة
                        </span>
                        <div
                          className="flex items-center gap-1"
                          role="group"
                          aria-label="تقييم المنصة بالنجوم"
                          onMouseLeave={() => setHoverStar(0)}
                        >
                          {[1, 2, 3, 4, 5].map((star) => {
                            const activeValue = hoverStar || userRating || Math.round(ratingAverage);
                            const filled = star <= activeValue;
                            const isInteractive = userRating === null && !ratingBusy;
                            return (
                              <button
                                key={star}
                                type="button"
                                disabled={!isInteractive}
                                onMouseEnter={() => {
                                  if (isInteractive) setHoverStar(star);
                                }}
                                onClick={() => void handleRatePlatform(star)}
                                aria-label={`تقييم ${star} من 5 نجوم`}
                                className={`p-0.5 transition-transform ${
                                  isInteractive
                                    ? 'cursor-pointer hover:scale-110'
                                    : 'cursor-default'
                                }`}
                              >
                                <Star
                                  className={`w-4 h-4 transition-colors ${
                                    filled
                                      ? 'text-amber-500 fill-amber-400'
                                      : 'text-slate-300'
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        {ratingFeedback ? (
                          <span className="font-semibold text-[#103576]">{ratingFeedback}</span>
                        ) : null}
                        {ratingCount > 0 ? (
                          <span className="font-mono tabular-nums text-slate-700">
                            <strong className="text-slate-900">{ratingAverage.toFixed(1)}</strong>{' '}
                            <span className="text-slate-500">({ratingCount})</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">اضغط على النجوم للتقييم</span>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-56 sm:h-80 lg:flex-1 lg:min-h-[300px] rounded-xl overflow-hidden bg-slate-100 border border-slate-200/80">
                      <img
                        src={heroImageUrl}
                        alt="مدخل وممر مدرسة ابن الجوزي للموهوبين"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                </div>

                {/* Full-Width 5-Column Live Metrics Strip Below Hero Split */}
                <div className="mt-8 sm:mt-12 pt-6 sm:pt-8 border-t border-slate-200/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-6 text-center lg:text-right">
                  <div>
                    <p className="text-xs text-slate-500">إجمالي القطع المعلنة</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                      {stats.total}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">متاح للاستلام الآن</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#103576] tabular-nums">
                      {stats.available}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">قيد طلب الاستلام</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-amber-700 tabular-nums">
                      {stats.claimed}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">تم تسليمها لأصحابها</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-700 tabular-nums">
                      {stats.received}
                    </p>
                  </div>
                  <div className="col-span-2 sm:col-span-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    <p className="text-xs text-slate-500">عدد زيارات الموقع</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                      {visitCount}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: Lost & Found School Catalog */}
            <section id="catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                    سجل المفقودات المعلنة
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    ابحث باسم القطعة أو مكان العثور أو الرقم المرجعي، ثم اضغط على القطعة لتقديم طلب الاستلام.
                  </p>
                </div>

                {/* Search Input */}
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    placeholder="ابحث عن جاكيت، لانش بوكس، MJ-101..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pr-10 pl-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#103576]/20 focus:border-[#103576]"
                  />
                </div>
              </div>

              {/* Interactive Filter Bars (Functional Buttons/Tabs) */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-2 lg:pb-0">
                  {CATEGORY_LIST.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedCategory === cat.id
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="w-full sm:w-auto flex sm:inline-flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg shrink-0">
                  {(
                    [
                      { id: 'all', label: 'الكل' },
                      { id: 'available', label: 'متاح' },
                      { id: 'claimed', label: 'قيد الطلب' },
                      { id: 'received', label: 'تم التسليم' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedStatus(st.id)}
                      className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center cursor-pointer ${
                        selectedStatus === st.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Catalog Grid */}
              {itemsLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="bg-white border border-slate-200/80 rounded-xl overflow-hidden animate-pulse"
                    >
                      <div className="aspect-[4/3] bg-slate-200/70" />
                      <div className="p-5 space-y-3">
                        <div className="h-3 bg-slate-200 rounded w-1/2" />
                        <div className="h-5 bg-slate-200 rounded w-3/4" />
                        <div className="h-9 bg-slate-100 rounded w-full mt-4" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
                  <p className="text-base font-semibold text-slate-900">
                    {items.length === 0
                      ? 'لم يتم نشر مفقودات في المنصة بعد'
                      : 'لا توجد قطع مطابقة لخيارات البحث الحالية'}
                  </p>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    {items.length === 0
                      ? 'يمكن لإدارة المدرسة الدخول إلى لوحة الإدارة لنشر المفقودات وإرسال إعلانات واتساب لأولياء الأمور.'
                      : 'جرّب تغيير التصنيف أو مسح كلمة البحث لعرض جميع المفقودات.'}
                  </p>
                  {items.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => setView('admin')}
                      className="px-5 py-2.5 text-sm font-medium text-white bg-[#103576] hover:bg-[#0B2554] rounded-lg transition-colors cursor-pointer"
                    >
                      الانتقال إلى لوحة الإدارة
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('all');
                        setSelectedStatus('all');
                      }}
                      className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      إعادة ضبط الفلاتر
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                  {filteredItems.map((item) => (
                    <article
                      key={item.id}
                      className="group bg-white border border-slate-200/90 rounded-xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <ItemPhotoGallery
                        images={getItemImages(item)}
                        alt={item.title}
                        category={item.category}
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.02]"
                        onSingleImageClick={() => setSelectedItemId(item.id)}
                      />

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          {/* Clean Unboxed Metadata (Zero Pills) */}
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <span className="font-mono font-medium text-slate-700">
                              {item.referenceCode}
                            </span>
                            {item.title !== CATEGORY_LABELS[item.category] && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{CATEGORY_LABELS[item.category]}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[150px]">
                              {item.foundLocation === 'داخل المدرسة' && item.description
                                ? item.description
                                : item.foundLocation}
                            </span>
                          </div>

                          <h3 className="text-base font-bold text-slate-900 leading-snug">
                            <button
                              type="button"
                              onClick={() => setSelectedItemId(item.id)}
                              className="text-right hover:text-[#103576] transition-colors cursor-pointer"
                            >
                              {item.title}
                            </button>
                          </h3>

                          <div className="space-y-1 pt-0.5">
                            <div className="flex items-center justify-between text-xs">
                              <span
                                className={`inline-flex items-center gap-1.5 font-semibold ${
                                  item.status === 'available'
                                    ? 'text-[#103576]'
                                    : item.status === 'claimed'
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                }`}
                              >
                                {item.status === 'received' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5" />
                                )}
                                <span>{ITEM_STATUS_LABELS[item.status]}</span>
                              </span>
                              <span className="font-mono tabular-nums text-slate-400">
                                {item.foundDate}
                              </span>
                            </div>

                            {item.status === 'received' && item.handedOverTo ? (
                              <p className="text-xs text-slate-700 leading-snug">
                                <span className="text-slate-500">الطالب المستلم:</span>{' '}
                                <span className="font-semibold text-slate-900">
                                  {item.handedOverTo}
                                </span>
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedItemId(item.id)}
                            className={`flex-1 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                              item.status === 'available'
                                ? 'bg-[#103576] hover:bg-[#0B2554] text-white'
                                : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
                            }`}
                          >
                            {item.status === 'available'
                              ? 'طلب استلام'
                              : item.status === 'received'
                                ? 'عرض تفاصيل التسليم'
                                : 'عرض حالة الطلب'}
                          </button>

                          <button
                            type="button"
                            onClick={() => setWhatsappItem(item)}
                            title="إرسال إعلان واتساب لأولياء الأمور"
                            aria-label={`إرسال إعلان ${item.title} عبر واتساب`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#15803D] bg-emerald-50/70 hover:bg-emerald-100/80 border border-emerald-200/70 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>واتساب</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Section 3: Editorial 3-Step Pickup Guide */}
            <section
              id="how-it-works"
              className="bg-white border-t border-slate-200/80 py-16"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="max-w-2xl mb-10">
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                    كيف تعمل منصة موجود؟
                  </h2>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    آلية واضحة تربط مكتب المفقودات في المدرسة بأولياء الأمور والطلاب حتى تسليم كل قطعة لصاحبها.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12 border-t border-slate-200 pt-8">
                  <div className="space-y-2.5">
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      01. تصوير ونشر المفقودات
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      تجمع إدارة المدرسة الأدوات المفقودة كالأقلام والجاكيتات واللانش بوكس، وتضيفها بصورة واضحة ورقم مرجعي ومكان العثور.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      02. إعلان فوري عبر واتساب
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      بضغطة واحدة يُجهّز إعلان منسق للقطعة مع رابط مباشر لإرساله عبر واتساب إلى مجموعات أولياء الأمور أو لولي أمر محدد.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      03. طلب استلام برقم الجوال
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      عند التعرف على القطعة، يسجل ولي الأمر أو الطالب الدخول برقم الجوال ويقدم طلب استلام، وبعد التسليم بالمدرسة توثّق الحالة بـ «تم الاستلام».
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="bg-white border-t border-slate-200/80 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span className="font-display font-bold text-slate-900 text-sm">منصة موجود</span>
            <span aria-hidden="true">·</span>
            <span>مدرسة ابن الجوزي للموهوبين</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={openCatalogSection}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              سجل المفقودات
            </button>
            <button
              type="button"
              onClick={() => setView('claims')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              متابعة طلباتي
            </button>
            <button
              type="button"
              onClick={() => setView('admin')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              لوحة الإدارة
            </button>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <ItemDetailModal
        item={selectedItem}
        onClose={() => {
          setSelectedItemId(null);
          if (window.location.search.includes('item=')) {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('item');
            window.history.replaceState({}, '', cleanUrl.toString());
          }
        }}
        onRequestPhoneLogin={() =>
          handleOpenPhoneModal(
            'أدخل رقم الجوال المستخدم في المدرسة للتواصل لتقديم طلب استلام هذه القطعة.',
          )
        }
        onShareWhatsApp={(item) => setWhatsappItem(item)}
      />

      <WhatsAppShareModal
        item={whatsappItem}
        onClose={() => setWhatsappItem(null)}
      />

      <PhoneLoginModal
        open={phoneModalOpen}
        onClose={() => setPhoneModalOpen(false)}
        subtitle={phoneModalSubtitle}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MojoProvider>
        <MojoShell />
      </MojoProvider>
    </ErrorBoundary>
  );
}
