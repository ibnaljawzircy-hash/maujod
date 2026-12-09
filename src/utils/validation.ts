import { CATEGORY_LABELS, type LostItem } from '../types';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  fullName: { min: 2, max: 100 },
  phone: { min: 8, max: 16, pattern: /^\+?[0-9]{8,15}$/ },
  studentName: { min: 2, max: 100 },
  studentClass: { min: 1, max: 60 },
  title: { min: 2, max: 120 },
  description: { max: 600 },
  foundLocation: { min: 2, max: 100 },
  foundDate: { length: 10, pattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/ },
  referenceCode: { min: 6, max: 13, pattern: /^MJ-[A-Z0-9]{3,10}$/ },
  imageUrl: { max: 350000 },
  galleryImage: { max: 190000, maxCount: 4 },
  verificationNote: { max: 400 },
  adminNote: { max: 300 },
  handedOverTo: { max: 100 },
} as const;

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function toWesternDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (d) => ARABIC_DIGITS[d] ?? d);
}

export function normalizePhone(raw: string): string {
  const western = toWesternDigits(raw).trim();
  const hasPlus = western.startsWith('+');
  const digits = western.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function isValidPhone(raw: string): boolean {
  const normalized = normalizePhone(raw);
  return (
    normalized.length >= FIELD_LIMITS.phone.min &&
    normalized.length <= FIELD_LIMITS.phone.max &&
    FIELD_LIMITS.phone.pattern.test(normalized)
  );
}

export function formatPhoneForDisplay(phone: string): string {
  const normalized = normalizePhone(phone);
  if (normalized.length === 10 && normalized.startsWith('05')) {
    return `${normalized.slice(0, 3)} ${normalized.slice(3, 6)} ${normalized.slice(6)}`;
  }
  return normalized;
}

export function formatPhoneForWhatsApp(rawPhone: string, defaultCountryCode = '966'): string {
  const digits = toWesternDigits(rawPhone).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    return digits.slice(2);
  }
  if (digits.startsWith('05') && digits.length === 10) {
    return `${defaultCountryCode}${digits.slice(1)}`;
  }
  if (digits.startsWith('5') && digits.length === 9) {
    return `${defaultCountryCode}${digits}`;
  }
  return digits;
}

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function generateReferenceCode(): string {
  const num = Math.floor(100 + Math.random() * 900);
  return `MJ-${num}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildItemDirectUrl(itemId: string): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('item', itemId);
  return url.toString();
}

export function buildWhatsAppAnnouncement(item: LostItem): string {
  const itemUrl = buildItemDirectUrl(item.id);
  const categoryName = CATEGORY_LABELS[item.category];
  return [
    'السلام عليكم ورحمة الله وبركاته',
    'إعلان من *منصة موجود — مدرسة ابن الجوزي للموهوبين*',
    '',
    `تم العثور على قطعة مفقودة بالمدرسة:`,
    `• القطعة: ${item.title}`,
    `• التصنيف: ${categoryName}`,
    `• مكان العثور: ${item.foundLocation}`,
    `• تاريخ العثور: ${item.foundDate}`,
    `• الرقم المرجعي: ${item.referenceCode}`,
    item.description ? `• تفاصيل إضافية: ${item.description}` : '',
    '',
    'في حال التعرف على القطعة، يرجى فتح الرابط أدناه وتسجيل الدخول برقم الجوال لتقديم طلب الاستلام:',
    itemUrl,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function buildWhatsAppPickupReady(params: {
  parentName: string;
  studentName: string;
  itemTitle: string;
  referenceCode: string;
}): string {
  return [
    `السلام عليكم ${params.parentName}،`,
    `بخصوص طلب الاستلام المقدم عبر *منصة موجود — مدرسة ابن الجوزي للموهوبين* للطالب (${params.studentName}):`,
    `• القطعة: ${params.itemTitle} (${params.referenceCode})`,
    '',
    'القطعة جاهزة للتسليم في مكتب المفقودات بالمدرسة، نرجو مراجعة الإدارة لاستلامها وتأكيد التسليم.',
  ].join('\n');
}

export function buildWhatsAppHref(message: string, rawPhone?: string): string {
  const encodedText = encodeURIComponent(message);
  const formattedPhone = rawPhone ? formatPhoneForWhatsApp(rawPhone) : '';
  if (formattedPhone) {
    return `https://wa.me/${formattedPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}

export async function compressImageToDataUrl(
  file: File,
  options?: { maxWidth?: number; maxHeight?: number; maxChars?: number },
): Promise<string> {
  const maxWidth = options?.maxWidth ?? 800;
  const maxHeight = options?.maxHeight ?? 600;
  const maxChars = options?.maxChars ?? FIELD_LIMITS.imageUrl.max;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('الملف المختار ليس صورة صالحة.'));
      img.onload = () => {
        let { width, height } = img;

        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة في المتصفح.'));
          return;
        }
        ctx.fillStyle = '#F8F9FA';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.82;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > maxChars && quality > 0.3) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        if (dataUrl.length > maxChars) {
          reject(new Error('حجم الصورة كبير جداً، يرجى اختيار صورة أصغر.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function compressHeroImageToDataUrl(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxWidth: 1280,
    maxHeight: 850,
    maxChars: 550_000,
  });
}

export function compressGalleryImageToDataUrl(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxWidth: 800,
    maxHeight: 600,
    maxChars: FIELD_LIMITS.galleryImage.max,
  });
}
