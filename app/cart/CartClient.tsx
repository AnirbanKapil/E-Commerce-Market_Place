'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  getErrorMessage,
  useRemoveCartItem,
  useStoreCart,
  useUpdateCartItem,
} from '@/app/storefront/cartApi';
import { multiplyMoney, totalMoney } from '@/lib/money';

export default function CartClient() {
  const { data, isLoading, isError, error, refetch } = useStoreCart();
  const updateCartItem = useUpdateCartItem();
  const removeCartItem = useRemoveCartItem();
  const items = data?.cart ?? [];
  const subtotal = totalMoney(items.map((item) => ({
    amount: item.product.price,
    quantity: item.quantity,
  })));
  const cartActionError = updateCartItem.error ?? removeCartItem.error;
  const firstImageItemId = items.find((item) => item.product.imageUrl)?.id;

  if (isLoading) return <p className="mt-10 text-sm text-neutral-500">Loading your cart…</p>;

  if (isError) {
    const message = getErrorMessage(error);
    const needsSignIn = message.toLowerCase().includes('authenticated');
    return (
      <div className="mt-10 rounded-xl border border-neutral-200 p-6 dark:border-neutral-800">
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">{message}</p>
        <div className="mt-4 flex gap-4 text-sm">
          {needsSignIn ? (
            <Link className="font-semibold underline" href="/login?callbackUrl=/cart">Sign in to view your cart</Link>
          ) : (
            <button className="font-semibold underline" onClick={() => void refetch()}>Try again</button>
          )}
          <Link className="underline" href="/products">Continue shopping</Link>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mt-10 rounded-xl border border-dashed border-neutral-300 px-6 py-16 text-center dark:border-neutral-700">
        <h2 className="text-lg font-semibold">Your cart is empty</h2>
        <p className="mt-2 text-sm text-neutral-500">Find something you love in the store.</p>
        <Link href="/products" className="mt-6 inline-flex rounded-md bg-neutral-900 px-5 py-3 text-sm font-semibold text-white dark:bg-white dark:text-neutral-900">Browse products</Link>
      </div>
    );
  }

  return (
    <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_320px]">
      <section aria-label="Cart items" className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {cartActionError && (
          <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
            {getErrorMessage(cartActionError)}
          </p>
        )}
        {items.map(({ id, quantity, product }) => (
          <article key={id} className="flex gap-5 py-6 first:pt-0">
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-100 text-2xl font-bold text-neutral-400 dark:bg-neutral-900 dark:text-neutral-600">
              {product.imageUrl ? <Image src={product.imageUrl} alt={product.name} fill unoptimized sizes="96px" loading={id === firstImageItemId ? 'eager' : undefined} className="object-cover" /> : product.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex min-w-0 flex-1 justify-between gap-4">
              <div>
                <h2 className="font-semibold">{product.name}</h2>
                <p className="mt-1 line-clamp-2 text-sm text-neutral-500">{product.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center rounded-md border border-neutral-300 dark:border-neutral-700">
                    <button
                      type="button"
                      aria-label={`Decrease ${product.name} quantity`}
                      disabled={quantity <= 1 || updateCartItem.isPending || removeCartItem.isPending}
                      onClick={() => updateCartItem.mutate({ cartItemId: id, quantity: quantity - 1 })}
                      className="h-9 w-9 rounded-l-md text-lg hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-neutral-800"
                    >
                      −
                    </button>
                    <span aria-live="polite" className="min-w-9 text-center text-sm">{quantity}</span>
                    <button
                      type="button"
                      aria-label={`Increase ${product.name} quantity`}
                      disabled={quantity >= product.stock || updateCartItem.isPending || removeCartItem.isPending}
                      onClick={() => updateCartItem.mutate({ cartItemId: id, quantity: quantity + 1 })}
                      className="h-9 w-9 rounded-r-md text-lg hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-neutral-800"
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={updateCartItem.isPending || removeCartItem.isPending}
                    onClick={() => removeCartItem.mutate({ cartItemId: id })}
                    className="text-sm font-medium text-red-700 underline underline-offset-2 hover:text-red-900 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                  >
                    Remove
                  </button>
                </div>
              </div>
              <p className="shrink-0 font-semibold">{multiplyMoney(product.price, quantity)}</p>
            </div>
          </article>
        ))}
      </section>

      <aside className="h-fit rounded-xl border border-neutral-200 p-6 dark:border-neutral-800">
        <h2 className="text-lg font-semibold">Order summary</h2>
        <div className="mt-6 flex justify-between text-sm"><span className="text-neutral-500">Subtotal</span><span>{subtotal}</span></div>
        <p className="mt-3 text-xs leading-5 text-neutral-500">Shipping and taxes, if applicable, are not included in this total.</p>
        <div className="mt-6 border-t border-neutral-200 pt-5 dark:border-neutral-800">
          <div className="flex justify-between font-semibold"><span>Total</span><span>{subtotal}</span></div>
          <Link href="/checkout" className="mt-6 flex w-full justify-center rounded-md bg-neutral-900 px-4 py-3 text-sm font-semibold text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">Continue to checkout</Link>
        </div>
      </aside>
    </div>
  );
}
