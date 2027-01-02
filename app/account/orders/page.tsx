import Link from 'next/link';
import OrdersHistory from '../OrdersHistory';

export default function CustomerOrdersPage() {
  return (
    <main className="min-h-screen bg-[#e9e7e1] text-neutral-950">
      <section className="border-b border-[#d8d5cc] bg-[#f1efe9]">
        <div className="mx-auto max-w-5xl px-6 py-10 sm:px-8 lg:px-10">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Account</p>
          <div className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
                Order history
              </h1>
              <p className="mt-2 max-w-xl text-sm text-neutral-600">
                Review the orders you have placed and follow their current status.
              </p>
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

      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-8 lg:px-10">
        <OrdersHistory />
      </div>
    </main>
  );
}
