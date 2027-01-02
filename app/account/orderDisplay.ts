import {
  FulfillmentStatus,
  OrderStatus,
  PaymentStatus,
  ProductMediaType,
  RefundStatus,
} from '@/lib/generated';
import { parseMoneyToMinorUnits } from '@/lib/money';

export const orderStatusMeta: Record<OrderStatus, { label: string; className: string }> = {
  [OrderStatus.Pending]: {
    label: 'Pending',
    className: 'bg-amber-100 text-amber-900',
  },
  [OrderStatus.Processing]: {
    label: 'Processing',
    className: 'bg-sky-100 text-sky-900',
  },
  [OrderStatus.Shipped]: {
    label: 'Shipped',
    className: 'bg-indigo-100 text-indigo-900',
  },
  [OrderStatus.Delivered]: {
    label: 'Delivered',
    className: 'bg-emerald-100 text-emerald-900',
  },
  [OrderStatus.Cancelled]: {
    label: 'Cancelled',
    className: 'bg-neutral-200 text-neutral-700',
  },
  [OrderStatus.RefundPending]: {
    label: 'Refund pending',
    className: 'bg-orange-100 text-orange-900',
  },
  [OrderStatus.RefundFailed]: {
    label: 'Refund failed',
    className: 'bg-red-100 text-red-900',
  },
  [OrderStatus.Refunded]: {
    label: 'Refunded',
    className: 'bg-teal-100 text-teal-900',
  },
};

export const fulfillmentStatusMeta: Record<FulfillmentStatus, { label: string; className: string }> = {
  [FulfillmentStatus.Pending]: {
    label: 'Pending',
    className: 'bg-amber-100 text-amber-900',
  },
  [FulfillmentStatus.Processing]: {
    label: 'Processing',
    className: 'bg-sky-100 text-sky-900',
  },
  [FulfillmentStatus.Shipped]: {
    label: 'Shipped',
    className: 'bg-indigo-100 text-indigo-900',
  },
  [FulfillmentStatus.Delivered]: {
    label: 'Delivered',
    className: 'bg-emerald-100 text-emerald-900',
  },
  [FulfillmentStatus.Cancelled]: {
    label: 'Cancelled',
    className: 'bg-neutral-200 text-neutral-700',
  },
};

export const paymentStatusMeta: Record<PaymentStatus, { label: string; className: string }> = {
  [PaymentStatus.Creating]: {
    label: 'Creating',
    className: 'bg-neutral-100 text-neutral-700',
  },
  [PaymentStatus.Created]: {
    label: 'Created',
    className: 'bg-neutral-100 text-neutral-700',
  },
  [PaymentStatus.Authorized]: {
    label: 'Authorized',
    className: 'bg-sky-100 text-sky-900',
  },
  [PaymentStatus.Captured]: {
    label: 'Captured',
    className: 'bg-emerald-100 text-emerald-900',
  },
  [PaymentStatus.Failed]: {
    label: 'Failed',
    className: 'bg-red-100 text-red-900',
  },
  [PaymentStatus.Cancelled]: {
    label: 'Cancelled',
    className: 'bg-neutral-200 text-neutral-700',
  },
  [PaymentStatus.Expired]: {
    label: 'Expired',
    className: 'bg-amber-100 text-amber-900',
  },
};

export const refundStatusMeta: Record<RefundStatus, { label: string; className: string }> = {
  [RefundStatus.Requested]: {
    label: 'Requested',
    className: 'bg-amber-100 text-amber-900',
  },
  [RefundStatus.Processing]: {
    label: 'Processing',
    className: 'bg-sky-100 text-sky-900',
  },
  [RefundStatus.Completed]: {
    label: 'Completed',
    className: 'bg-emerald-100 text-emerald-900',
  },
  [RefundStatus.Failed]: {
    label: 'Failed',
    className: 'bg-red-100 text-red-900',
  },
};

function formatInrMinorUnits(minorUnits: bigint): string {
  const sign = minorUnits < 0n ? '-' : '';
  const absolute = minorUnits < 0n ? -minorUnits : minorUnits;
  const whole = (absolute / 100n).toLocaleString('en-IN');
  const fraction = String(absolute % 100n).padStart(2, '0');
  return `${sign}₹${whole}.${fraction}`;
}

export function formatInr(value: string): string {
  return formatInrMinorUnits(parseMoneyToMinorUnits(value));
}

export function formatLineTotalInr(price: string, quantity: number): string {
  return formatInrMinorUnits(parseMoneyToMinorUnits(price) * BigInt(quantity));
}

function parseDisplayDate(value: string): Date | null {
  const date = /^\d{10,}$/.test(value) ? new Date(Number(value)) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatOrderDate(value: string): string {
  const date = parseDisplayDate(value);
  if (!date) return value;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatOrderDateTime(value: string): string {
  const date = parseDisplayDate(value);
  if (!date) return value;
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function getProductImageUrl(product: {
  imageUrl?: string | null;
  media: Array<{ mediaType: ProductMediaType; url: string }>;
}): string | null {
  const imageMedia = product.media.find((media) => media.mediaType === ProductMediaType.Image);
  return imageMedia?.url ?? product.imageUrl ?? null;
}
