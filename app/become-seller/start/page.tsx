'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useBecomeSellerMutation } from '@/lib/generated';

export default function BecomeSellerPage() {
  const router = useRouter();
  const { data: session, status, update } = useSession();
  const [storeName, setStoreName] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRefreshingSession, setIsRefreshingSession] = useState(false);
  const becomeSeller = useBecomeSellerMutation();

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const cleanName = storeName.trim();
    if (!cleanName) {
      setErrorMessage('Enter a name for your store.');
      return;
    }

    try {
      await becomeSeller.mutateAsync({ storeName: cleanName });
      setIsRefreshingSession(true);
      const refreshedSession = await update();
      if (refreshedSession?.user?.role !== 'SELLER') {
        setErrorMessage('Your store was created, but your session could not be refreshed. Sign out and sign back in to continue.');
        return;
      }

      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to create your seller account.');
    } finally {
      setIsRefreshingSession(false);
    }
  };

  if (status === 'loading') {
    return (
      <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-600">
        Checking your account…
      </main>
    );
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-950">
        <section className="mx-auto max-w-xl rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-8 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Sell on Cartvantage</p>
          <h1 className="mt-3 text-3xl font-semibold">Sign in to become a seller</h1>
          <p className="mt-3 text-sm leading-6 text-neutral-600">
            Sign in to upgrade your customer account, or create a new account and choose Seller during registration.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/login?callbackUrl=%2Fbecome-seller%2Fstart"
              className="rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm font-semibold text-neutral-900 hover:bg-white"
            >
              Create an account
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (session.user?.role === 'SELLER') {
    return (
      <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-950">
        <section className="mx-auto max-w-xl rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-8 text-center">
          <h1 className="text-2xl font-semibold">You’re already a seller</h1>
          <p className="mt-2 text-sm text-neutral-600">Manage your store and products in your seller workspace.</p>
          <Link href="/dashboard" className="mt-6 inline-flex rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800">
            Open seller workspace
          </Link>
        </section>
      </main>
    );
  }

  if (session.user?.role !== 'USER') {
    return (
      <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-950">
        <section className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center">
          <h1 className="text-2xl font-semibold text-amber-950">This account can’t become a seller</h1>
          <p className="mt-2 text-sm text-amber-900">Administrator accounts keep their existing permissions and can’t be converted.</p>
          <Link href="/products" className="mt-6 inline-flex rounded-full border border-amber-300 px-5 py-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-100">
            Return to products
          </Link>
        </section>
      </main>
    );
  }

  const isPending = becomeSeller.isPending || isRefreshingSession;

  return (
    <main className="min-h-screen bg-[#e9e7e1] px-6 py-12 text-neutral-950">
      <section className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-[#d8d5cc] bg-[#f8f6f0] shadow-sm">
        <div className="border-b border-[#d8d5cc] bg-[#f1efe9] px-8 py-8 sm:px-10">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Seller account setup</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Turn your account into a store</h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-neutral-600">
            Choose a store name to start listing products. Your existing account and sign-in details stay the same.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-8 py-8 sm:px-10">
          {errorMessage && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {errorMessage}
            </p>
          )}

          <div>
            <label htmlFor="seller-store-name" className="block text-sm font-semibold text-neutral-800">
              Store name
            </label>
            <input
              id="seller-store-name"
              type="text"
              value={storeName}
              onChange={(event) => setStoreName(event.target.value)}
              maxLength={100}
              required
              autoComplete="organization"
              placeholder="Carter Goods"
              className="mt-2 w-full rounded-xl border border-[#d8d5cc] bg-white px-4 py-3 text-sm outline-none transition focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
            />
            <p className="mt-2 text-xs text-neutral-500">You can change this later from your seller workspace.</p>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-[#e5e2d9] pt-5 sm:flex-row sm:justify-end">
            <Link
              href="/products"
              className="inline-flex justify-center rounded-full border border-neutral-300 px-5 py-2.5 text-sm font-semibold text-neutral-800 hover:bg-white"
            >
              Maybe later
            </Link>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex justify-center rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isPending ? 'Setting up your store…' : 'Become a seller'}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
