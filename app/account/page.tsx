'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import OrdersHistory from './OrdersHistory';

export default function AccountPage() {
  const { data: session, status } = useSession();

  if (status === 'loading') {
    return (
      <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-600">
        Loading your account…
      </main>
    );
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-950">
        <section className="mx-auto max-w-xl rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-8 text-center">
          <h1 className="text-2xl font-semibold">Sign in to view your account</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Your order history is available to signed-in customers.
          </p>
          <Link
            href="/login?callbackUrl=/account"
            className="mt-6 inline-flex rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Sign in
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#e9e7e1] text-neutral-950">
      <section className="border-b border-[#d8d5cc] bg-[#f1efe9]">
        <div className="mx-auto max-w-5xl px-6 py-10 sm:px-8 lg:px-10">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Account</p>
          <div className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h1 className="truncate text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
                {session.user?.name || 'Your account'}
              </h1>
              {session.user?.email && (
                <p className="mt-2 break-all text-sm text-neutral-600">{session.user.email}</p>
              )}
            </div>
            <Link
              href="/products"
              className="inline-flex w-fit shrink-0 items-center justify-center rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-semibold text-neutral-900 transition hover:border-neutral-900"
            >
              Continue shopping
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-6 px-6 py-8 sm:px-8 lg:px-10">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Orders</p>
          <h2 className="mt-2 text-xl font-semibold">Order history</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Every order you have placed, newest first.
          </p>
        </div>
        <OrdersHistory />
      </div>
    </main>
  );
}
