import { useEffect, useState } from 'react';
import { Backpack, CupSoda, Images, Package, Pencil, Shirt, UtensilsCrossed } from 'lucide-react';
import { CATEGORY_LABELS, type ItemCategory } from '../types';

interface ItemImageProps {
  src?: string;
  alt: string;
  category: ItemCategory;
  className?: string;
}

const CATEGORY_ICON_MAP = {
  jackets: Shirt,
  lunchboxes: UtensilsCrossed,
  stationery: Pencil,
  bags: Backpack,
  bottles: CupSoda,
  other: Package,
} as const;

export function ItemImage({ src, alt, category, className = '' }: ItemImageProps) {
  const [failed, setFailed] = useState(false);
  const Icon = CATEGORY_ICON_MAP[category] ?? Package;

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`w-full h-full bg-slate-100 flex flex-col items-center justify-center gap-2 text-slate-400 select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <Icon className="w-10 h-10 stroke-[1.5]" />
        <span className="text-xs font-medium text-slate-500">
          {CATEGORY_LABELS[category]}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

interface ItemPhotoGalleryProps {
  images: string[];
  alt: string;
  category: ItemCategory;
  className?: string;
  imgClassName?: string;
  onSingleImageClick?: () => void;
  showThumbnails?: boolean;
  showHint?: boolean;
}

export function ItemPhotoGallery({
  images,
  alt,
  category,
  className = '',
  imgClassName = '',
  onSingleImageClick,
  showThumbnails = false,
  showHint = false,
}: ItemPhotoGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const total = images.length;
  const safeIndex = total > 0 ? activeIndex % total : 0;
  const currentSrc = total > 0 ? images[safeIndex] : '';

  useEffect(() => {
    setActiveIndex(0);
  }, [images.length, images[0]]);

  const hasMultiple = total > 1;

  function handleMainClick() {
    if (hasMultiple) {
      setActiveIndex((prev) => (prev + 1) % total);
      return;
    }
    onSingleImageClick?.();
  }

  return (
    <div className={`w-full ${className}`}>
      <button
        type="button"
        onClick={handleMainClick}
        title={hasMultiple ? 'اضغط على الصورة لعرض الصورة التالية' : alt}
        aria-label={
          hasMultiple
            ? `${alt} — صورة ${safeIndex + 1} من ${total}، اضغط لعرض الصورة التالية`
            : alt
        }
        className="relative aspect-[4/3] w-full bg-[#F1F5F9] overflow-hidden block text-right cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#103576]"
      >
        <ItemImage
          src={currentSrc}
          alt={hasMultiple ? `${alt} (${safeIndex + 1}/${total})` : alt}
          category={category}
          className={imgClassName}
        />

        {hasMultiple && (
          <>
            {/* Compact numeric counter overlay anchored top-right for clear visibility */}
            <span
              className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/80 text-white text-xs font-mono font-semibold tabular-nums backdrop-blur-[2px] shadow-xs pointer-events-none"
            >
              <Images className="w-3.5 h-3.5 opacity-90 shrink-0" />
              <span dir="ltr">
                {safeIndex + 1}/{total}
              </span>
            </span>

            {/* Bottom segmented progress bars */}
            <div
              className="absolute inset-x-3 bottom-2.5 flex items-center gap-1.5 pointer-events-none"
              aria-hidden="true"
            >
              {images.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1 flex-1 rounded-full transition-colors ${
                    idx === safeIndex ? 'bg-white shadow-sm' : 'bg-white/45'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </button>

      {hasMultiple && showHint && (
        <p className="mt-1.5 text-[11px] text-slate-500 text-center">
          اضغط على الصورة مباشرة للانتقال إلى الصورة التالية ({safeIndex + 1} من {total})
        </p>
      )}

      {hasMultiple && showThumbnails && (
        <div className="mt-2.5 grid grid-cols-4 gap-2">
          {images.map((imgUrl, idx) => (
            <button
              key={`${idx}-${imgUrl.slice(0, 24)}`}
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`عرض الصورة رقم ${idx + 1}`}
              className={`aspect-[4/3] rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
                idx === safeIndex
                  ? 'border-[#103576] ring-2 ring-[#103576]/20'
                  : 'border-slate-200 hover:border-slate-400 opacity-80 hover:opacity-100'
              }`}
            >
              <ItemImage src={imgUrl} alt={`${alt} ${idx + 1}`} category={category} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
