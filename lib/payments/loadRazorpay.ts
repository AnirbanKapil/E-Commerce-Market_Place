const RAZORPAY_CHECKOUT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

export type RazorpayCheckoutPayment = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export type RazorpayCheckoutOptions = {
  key: string;
  amount: number;
  currency: string;
  name?: string;
  description?: string;
  image?: string;
  order_id: string;
  handler?: (response: RazorpayCheckoutPayment) => void | Promise<void>;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: { color?: string };
  modal?: { ondismiss?: () => void };
};

export type RazorpayCheckoutInstance = {
  open: () => void;
  close?: () => void;
  on?: (event: string, handler: (response: unknown) => void) => void;
};

export type RazorpayCheckoutConstructor = new (
  options: RazorpayCheckoutOptions,
) => RazorpayCheckoutInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayCheckoutConstructor;
  }
}

let loadingPromise: Promise<boolean> | null = null;

function isRazorpayAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.Razorpay === 'function';
}

export async function loadRazorpay(): Promise<boolean> {
  if (isRazorpayAvailable()) return true;
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (loadingPromise) return loadingPromise;

  loadingPromise = new Promise<boolean>((resolve) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_URL}"]`,
    );
    const script = existingScript ?? document.createElement('script');
    const created = existingScript === null;
    let settled = false;

    const settle = (loaded: boolean) => {
      if (settled) return;
      settled = true;
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
      loadingPromise = null;

      const available = loaded && isRazorpayAvailable();
      if (!available) script.remove();
      resolve(available);
    };

    const handleLoad = () => settle(true);
    const handleError = () => settle(false);

    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);

    if (created) {
      script.src = RAZORPAY_CHECKOUT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return loadingPromise;
}
