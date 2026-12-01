import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Become a Seller | Cartvantage',
  description: 'Explore Cartvantage seller features, onboarding steps, fees, and general tax information.',
};

const availableFeatures = [
  {
    number: '01',
    title: 'Your own storefront',
    description: 'Set your store name and build a home for your products on Cartvantage.',
  },
  {
    number: '02',
    title: 'Product listings',
    description: 'Add products with descriptions, categories, prices, and images.',
  },
  {
    number: '03',
    title: 'Inventory control',
    description: 'Update stock, see low-stock items, and activate or pause listings.',
  },
];

const plannedFeatures = [
  'Seller order management',
  'Sales overview and reporting',
  'Shipping and payout tools',
];

const onboardingSteps = [
  {
    number: '1',
    title: 'Sign in or create an account',
    description: 'Use your existing customer account, or register and choose Seller.',
  },
  {
    number: '2',
    title: 'Name your store',
    description: 'No second signup is needed. Your existing account becomes your seller account.',
  },
  {
    number: '3',
    title: 'Set up your catalog',
    description: 'Add products, descriptions, prices, and the stock you have available.',
  },
];

export default function BecomeSellerPage() {
  return (
    <main className="min-h-screen bg-[#e9e7e1] text-neutral-950">
      <section className="border-b border-[#d8d5cc] bg-[#f1efe9]">
        <div className="mx-auto grid max-w-7xl gap-10 px-6 py-14 sm:px-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)] lg:items-center lg:px-10 lg:py-20">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
              Sell on Cartvantage
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-[-0.05em] sm:text-6xl">
              Bring your products to a new storefront.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-neutral-600">
              Set up your store, list products, and manage your inventory. Start with your
              existing account—no second signup required.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/become-seller/start"
                className="inline-flex items-center justify-center rounded-full bg-emerald-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800"
              >
                Set up your seller account
              </Link>
              <a
                href="#seller-features"
                className="inline-flex items-center justify-center rounded-full border border-neutral-300 px-6 py-3 text-sm font-semibold text-neutral-800 transition hover:bg-white"
              >
                Explore seller features
              </a>
            </div>
          </div>

          <aside className="rounded-3xl border border-[#d8d5cc] bg-[#f8f6f0] p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-emerald-700">
              Straightforward to get started
            </p>
            <p className="mt-4 text-2xl font-semibold tracking-tight">
              One account. One store. Your catalog.
            </p>
            <p className="mt-3 text-sm leading-6 text-neutral-600">
              Choose a store name to upgrade your customer account. Keep your sign-in details
              and manage your store from the seller workspace.
            </p>
          </aside>
        </div>
      </section>

      <section id="seller-features" className="mx-auto max-w-7xl scroll-mt-8 px-6 py-14 sm:px-8 lg:px-10 lg:py-16">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Seller toolkit</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.035em]">What you can manage</h2>
          </div>
          <p className="max-w-lg text-sm leading-6 text-neutral-600">
            We’re building the seller experience in stages. Here’s what’s available now and what’s coming next.
          </p>
        </div>

        <div className="mt-7 grid gap-4 md:grid-cols-3">
          {availableFeatures.map((feature) => (
            <article key={feature.number} className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-6">
              <p className="text-xs font-bold tracking-[0.14em] text-emerald-700">{feature.number}</p>
              <h3 className="mt-5 text-lg font-semibold">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-neutral-600">{feature.description}</p>
              <span className="mt-5 inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
                Available now
              </span>
            </article>
          ))}
        </div>

        <div className="mt-5 rounded-2xl border border-[#d8d5cc] bg-[#f1efe9] p-6 sm:flex sm:items-center sm:justify-between sm:gap-8">
          <div className="max-w-sm">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-500">On the roadmap</p>
            <h3 className="mt-2 text-lg font-semibold">More seller tools are planned</h3>
          </div>
          <ul className="mt-4 grid gap-2 text-sm text-neutral-700 sm:mt-0 sm:grid-cols-3 sm:gap-5">
            {plannedFeatures.map((feature) => (
              <li key={feature} className="flex items-start gap-2">
                <span aria-hidden="true" className="mt-0.5 text-emerald-700">○</span>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-y border-[#d8d5cc] bg-[#f1efe9]">
        <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-10 lg:py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Getting started</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.035em]">Three simple steps</h2>
          </div>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {onboardingSteps.map((step) => (
              <li key={step.number} className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-6">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-emerald-700 text-sm font-semibold text-white">
                  {step.number}
                </span>
                <h3 className="mt-5 font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-neutral-600">{step.description}</p>
              </li>
            ))}
          </ol>
          <p className="mt-5 max-w-3xl text-xs leading-5 text-neutral-500">
            Seller order handling and payout tools are still being developed. We’ll explain the
            available seller workflow and applicable terms before sellers are asked to accept or fulfill orders.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-5 px-6 py-14 sm:px-8 lg:grid-cols-2 lg:px-10 lg:py-16">
        <article className="rounded-3xl border border-[#d8d5cc] bg-[#f8f6f0] p-7 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Fees and platform cuts</p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight">No surprise deductions</h2>
          <p className="mt-3 text-sm leading-6 text-neutral-600">
            Our commission and fee schedule has not been finalized. We’ll clearly disclose the
            full breakdown—including any platform commission and applicable third-party payment
            or shipping charges—before sellers are asked to accept orders.
          </p>
          <p className="mt-4 rounded-xl bg-[#f1efe9] p-4 text-sm font-medium leading-6 text-neutral-800">
            No fee percentages are being quoted at this stage.
          </p>
        </article>

        <article className="rounded-3xl border border-[#d8d5cc] bg-[#f8f6f0] p-7 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Taxes</p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight">Know what applies to you</h2>
          <p className="mt-3 text-sm leading-6 text-neutral-600">
            Tax requirements can depend on where you operate, what you sell, and your business
            circumstances. Sellers should check the rules that apply to them with a qualified
            tax professional or local authority.
          </p>
          <p className="mt-4 text-xs leading-5 text-neutral-500">
            This is general information, not tax or legal advice. Cartvantage will explain its
            tax-related processes and responsibilities before seller orders are enabled.
          </p>
        </article>
      </section>

      <section className="mx-auto max-w-7xl px-6 pb-16 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-5 rounded-3xl bg-[#163d2f] px-7 py-9 text-white sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Ready to set up your store?</h2>
            <p className="mt-2 text-sm leading-6 text-emerald-50">
              Use your current customer account and choose a name for your store.
            </p>
          </div>
          <Link
            href="/become-seller/start"
            className="inline-flex shrink-0 items-center justify-center rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#163d2f] transition hover:bg-emerald-50"
          >
            Continue to setup
          </Link>
        </div>
      </section>
    </main>
  );
}
