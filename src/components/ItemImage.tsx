import { useState } from 'react';
import { Backpack, CupSoda, Package, Pencil, Shirt, UtensilsCrossed } from 'lucide-react';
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
