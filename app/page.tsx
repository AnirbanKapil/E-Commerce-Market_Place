import Link from 'next/link'

const features = [
  {
    title: 'Discover products',
    description: 'Search an active catalog and find products by name or description in seconds.',
    icon: '01',
  },
  {
    title: 'Shop with confidence',
    description: 'See live stock availability, product details, prices, and clear out-of-stock states.',
    icon: '02',
  },
  {
    title: 'Checkout smoothly',
    description: 'Move from your cart to a complete order with inventory-safe transactions.',
    icon: '03',
  },
  {
    title: 'Manage inventory',
    description: 'Sellers and administrators can publish products, update stock, and organize the catalog.',
    icon: '04',
  },
]

const steps = [
  ['Browse', 'Explore the latest products in the storefront.'],
  ['Add', 'Build your cart with the items you want.'],
  ['Checkout', 'Place an order and receive instant confirmation.'],
]

export default function Home() {
  return (
    <main className="overflow-hidden bg-[#f7f7f5] text-neutral-950">
      <section className="relative border-b border-neutral-200">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.12),transparent_32%),linear-gradient(to_bottom,transparent_95%,rgba(23,23,23,0.03)_95%)] bg-[size:auto,16px_16px]" />
        <div className="relative mx-auto grid min-h-[620px] max-w-7xl items-center gap-12 px-6 py-20 lg:grid-cols-[1.08fr_0.92fr] lg:px-8">
          <div className="max-w-3xl">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-neutral-600 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Commerce, simplified
            </div>
            <h1 className="max-w-3xl text-5xl font-semibold leading-[0.98] tracking-[-0.055em] sm:text-7xl lg:text-[82px]">
              Everything your store needs.
              <span className="block text-neutral-400">One clean place.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-neutral-600">
              Discover products, manage inventory, and complete orders through one fast,
              secure commerce platform.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/products"
                className="inline-flex items-center justify-center rounded-full bg-neutral-950 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                Browse the store
                <span className="ml-2" aria-hidden="true">→</span>
              </Link>
              <Link
                href="/cart"
                className="inline-flex items-center justify-center rounded-full border border-neutral-300 bg-white px-6 py-3.5 text-sm font-semibold text-neutral-900 transition hover:border-neutral-900"
              >
                View your cart
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[520px] lg:mr-0">
            <div className="absolute -inset-5 rounded-[32px] bg-emerald-100/70 blur-2xl" />
            <div className="relative overflow-hidden rounded-[28px] border border-neutral-200 bg-white p-4 shadow-[0_24px_80px_rgba(23,23,23,0.12)]">
              <div className="flex items-center justify-between border-b border-neutral-100 px-2 pb-4">
                <div>
                  <p className="text-xs font-medium text-neutral-400">Your storefront</p>
                  <p className="mt-1 text-lg font-semibold">Featured collection</p>
                </div>
                <div className="flex gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-neutral-200" />
                  <span className="h-2 w-2 rounded-full bg-neutral-200" />
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-4">
                {[['A', 'Daily essentials'], ['B', 'New arrivals'], ['C', 'Best sellers'], ['D', 'Featured finds']].map(([letter, label], index) => (
                  <div key={letter} className="rounded-2xl border border-neutral-100 bg-[#fafaf8] p-3">
                    <div className={`flex aspect-[4/3] items-center justify-center rounded-xl ${index === 1 ? 'bg-emerald-100 text-emerald-700' : 'bg-neutral-100 text-neutral-400'}`}>
                      <span className="text-4xl font-semibold">{letter}</span>
                    </div>
                    <p className="mt-3 truncate text-sm font-semibold">{label}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-xs text-neutral-400">In stock</span>
                      <span className="h-7 w-7 rounded-full bg-neutral-950 text-center text-sm leading-7 text-white">+</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[0.75fr_1.25fr]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Built for the whole journey</p>
            <h2 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">A complete store, without the clutter.</h2>
          </div>
          <p className="max-w-xl text-lg leading-8 text-neutral-500 lg:justify-self-end">
            Cartvantage brings storefront discovery, authenticated shopping, and inventory control together in a focused experience.
          </p>
        </div>

        <div className="mt-14 grid border-y border-neutral-200 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((feature, index) => (
            <article
              key={feature.title}
              className={`py-8 sm:px-6 lg:px-7 ${index > 0 ? 'border-t border-neutral-200 sm:border-t-0 sm:border-l' : ''} ${index === 2 ? 'sm:border-l-0 lg:border-l' : ''}`}
            >
              <span className="text-xs font-bold text-emerald-700">{feature.icon}</span>
              <h3 className="mt-12 text-xl font-semibold">{feature.title}</h3>
              <p className="mt-3 text-sm leading-6 text-neutral-500">{feature.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-neutral-200 bg-white">
        <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">How it works</p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight">From product to purchase.</h2>
            </div>
            <Link href="/register" className="text-sm font-semibold underline decoration-neutral-300 underline-offset-4 hover:decoration-neutral-950">
              Create an account
            </Link>
          </div>

          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-200 md:grid-cols-3">
            {steps.map(([title, description], index) => (
              <article key={title} className="bg-[#fafaf8] p-7 sm:p-9">
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-300 text-xs font-bold">
                  {index + 1}
                </span>
                <h3 className="mt-16 text-2xl font-semibold">{title}</h3>
                <p className="mt-3 max-w-xs text-sm leading-6 text-neutral-500">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-20 lg:px-8">
        <div className="relative overflow-hidden rounded-[28px] bg-neutral-950 px-7 py-12 text-white sm:px-12 sm:py-14">
          <div className="absolute right-0 top-0 h-full w-1/2 bg-[radial-gradient(circle_at_right,rgba(16,185,129,0.25),transparent_55%)]" />
          <div className="relative flex flex-col items-start justify-between gap-8 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-400">Ready when you are</p>
              <h2 className="mt-4 max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl">Start your next order today.</h2>
            </div>
            <Link
              href="/products"
              className="shrink-0 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-neutral-950 transition hover:bg-emerald-300"
            >
              Explore products
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}