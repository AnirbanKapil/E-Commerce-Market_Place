'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useStoreCart, getErrorMessage } from '@/app/storefront/cartApi';
import {
  loadRazorpay,
  type RazorpayCheckoutPayment,
} from '@/lib/payments/loadRazorpay';
import { multiplyMoney, totalMoney } from '@/lib/money';

type PaymentOrder = {
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  paymentId: string;
};

function getResponseError(value: unknown, fallback: string): string {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const error = (value as Record<string, unknown>).error;
    if (typeof error === 'string' && error.length > 0) return error;
  }
  return fallback;
}

function parsePaymentOrder(value: unknown): PaymentOrder | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.razorpayOrderId !== 'string' ||
    record.razorpayOrderId.length === 0 ||
    typeof record.amountPaise !== 'number' ||
    !Number.isSafeInteger(record.amountPaise) ||
    record.amountPaise <= 0 ||
    typeof record.currency !== 'string' ||
    record.currency.length === 0 ||
    typeof record.keyId !== 'string' ||
    record.keyId.length === 0 ||
    typeof record.paymentId !== 'string' ||
    record.paymentId.length === 0
  ) {
    return null;
  }

  return {
    razorpayOrderId: record.razorpayOrderId,
    amountPaise: record.amountPaise,
    currency: record.currency,
    keyId: record.keyId,
    paymentId: record.paymentId,
  };
}

export default function CheckoutClient() {
  const cart = useStoreCart();
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [paymentOrder, setPaymentOrder] = useState<PaymentOrder | null>(null);
  const [paymentResponse, setPaymentResponse] = useState<RazorpayCheckoutPayment | null>(null);
  const processingRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const items = cart.data?.cart ?? [];
  const cartSignature = items
    .map((item) => `${item.id}:${item.quantity}`)
    .sort()
    .join('|');
  const subtotal = totalMoney(items.map((item) => ({
    amount: item.product.price,
    quantity: item.quantity,
  })));

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [cartSignature]);

  const handlePlaceOrder = async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    setIsProcessing(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setPaymentOrder(null);
    setPaymentResponse(null);

    try {
      const razorpayLoaded = await loadRazorpay();
      if (!razorpayLoaded) {
        setErrorMessage('Unable to load Razorpay Checkout. Please check your connection and try again.');
        return;
      }

      if (idempotencyKeyRef.current === null) {
        idempotencyKeyRef.current = crypto.randomUUID();
      }
      const idempotencyKey = idempotencyKeyRef.current;
      const response = await fetch('/api/payments/order', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({}),
      });

      let data: unknown = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok) {
        setErrorMessage(
          getResponseError(data, 'Unable to create your payment order. Please try again.'),
        );
        return;
      }

      const order = parsePaymentOrder(data);
      if (!order) {
        setErrorMessage('Received an invalid payment order response. Please try again.');
        return;
      }

      setPaymentOrder(order);

      const RazorpayCheckout = window.Razorpay;
      if (typeof RazorpayCheckout !== 'function') {
        setErrorMessage('Razorpay Checkout is unavailable. Please refresh and try again.');
        return;
      }

      try {
        const checkout = new RazorpayCheckout({
          key: order.keyId,
          amount: order.amountPaise,
          currency: order.currency,
          order_id: order.razorpayOrderId,
          name: 'CartVantage',
          description: 'Secure checkout for your order',
          handler: (response) => {
            setPaymentResponse(response);
            setStatusMessage(null);
            idempotencyKeyRef.current = null;
          },
          modal: {
            ondismiss: () => {
              setPaymentResponse(null);
              setStatusMessage(
                'Checkout was closed before payment was completed. You can try again when ready.',
              );
            },
          },
        });
        checkout.open();
      } catch {
        setErrorMessage('Unable to open Razorpay Checkout. Please try again.');
      }
    } catch {
      setErrorMessage('Unable to start payment. Please check your connection and try again.');
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
    }
  };

  if (cart.isLoading) return <p className="mt-10 text-sm text-neutral-500">Loading your order...</p>;
  if (cart.isError) {
    const message = getErrorMessage(cart.error);
    return (
      <div className="mt-10 rounded-xl border border-neutral-200 p-6 dark:border-neutral-800">
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">{message}</p>
        {message.toLowerCase().includes('authenticated') && <Link href="/login?callbackUrl=/checkout" className="mt-4 inline-block text-sm font-semibold underline">Sign in to continue</Link>}
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="mt-10 rounded-xl border border-neutral-200 p-8 dark:border-neutral-800">
        <p className="font-medium">Your cart is empty.</p>
        <Link href="/products" className="mt-4 inline-block text-sm font-semibold underline">Browse products</Link>
      </div>
    );
  }

  return (
    <div className="mt-10">
      <section className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 px-6 dark:divide-neutral-800 dark:border-neutral-800">
        {items.map(({ id, quantity, product }) => (
          <div key={id} className="flex items-center gap-4 py-5">
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-100 text-lg font-bold text-neutral-400 dark:bg-neutral-900 dark:text-neutral-600">
              {product.imageUrl ? <Image src={product.imageUrl} alt={product.name} fill unoptimized sizes="64px" className="object-cover" /> : product.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{product.name}</p><p className="mt-1 text-sm text-neutral-500">Qty {quantity}</p></div>
            <p className="text-sm font-semibold">{multiplyMoney(product.price, quantity)}</p>
          </div>
        ))}
      </section>

      <aside className="mt-6 rounded-xl border border-neutral-200 p-6 dark:border-neutral-800">
        <div className="flex justify-between text-sm"><span className="text-neutral-500">Subtotal</span><span>{subtotal}</span></div>
        <div className="mt-3 flex justify-between text-sm"><span className="text-neutral-500">Shipping and taxes</span><span>Not included</span></div>
        <div className="mt-5 border-t border-neutral-200 pt-5 dark:border-neutral-800"><div className="flex justify-between font-semibold"><span>Order total</span><span>{subtotal}</span></div></div>
        {errorMessage && (
          <p role="alert" className="mt-5 text-sm text-red-600 dark:text-red-400">
            {errorMessage}
          </p>
        )}
        {paymentResponse && !errorMessage && (
          <p role="status" className="mt-5 text-sm text-emerald-700 dark:text-emerald-400">
            Payment details received. Order confirmation is pending.
          </p>
        )}
        {statusMessage && !errorMessage && (
          <p role="status" className="mt-5 text-sm text-neutral-600 dark:text-neutral-300">
            {statusMessage}
          </p>
        )}
        {paymentOrder && !errorMessage && !paymentResponse && !statusMessage && (
          <p role="status" className="mt-5 text-sm text-neutral-600 dark:text-neutral-300">
            Payment order created. Complete payment in the Razorpay Checkout window.
          </p>
        )}
        <button
          type="button"
          onClick={handlePlaceOrder}
          disabled={isProcessing}
          className="mt-4 w-full rounded-md bg-neutral-900 px-4 py-3 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-neutral-900"
        >
          {isProcessing ? 'Processing...' : 'Place order'}
        </button>
        <Link href="/cart" className="mt-4 block text-center text-sm text-neutral-500 underline">Back to cart</Link>
      </aside>
    </div>
  );
}
