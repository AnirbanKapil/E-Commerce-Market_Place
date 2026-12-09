'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useStoreCart, getErrorMessage } from '@/app/storefront/cartApi';
import { multiplyMoney, totalMoney } from '@/lib/money';

export default function CheckoutClient() {
  const cart = useStoreCart();
  const items = cart.data?.cart ?? [];
  const subtotal = totalMoney(items.map((item) => ({
    amount: item.product.price,
    quantity: item.quantity,
  })));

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
        <p role="status" className="mt-5 text-sm text-neutral-600 dark:text-neutral-300">
          Secure payment checkout is currently unavailable. Your cart remains unchanged.
        </p>
        <button disabled className="mt-4 w-full cursor-not-allowed rounded-md bg-neutral-900 px-4 py-3 text-sm font-semibold text-white opacity-60 dark:bg-white dark:text-neutral-900">
          Place order
        </button>
        <Link href="/cart" className="mt-4 block text-center text-sm text-neutral-500 underline">Back to cart</Link>
      </aside>
    </div>
  );
}
