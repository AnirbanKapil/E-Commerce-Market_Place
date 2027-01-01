'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useQueryClient } from '@tanstack/react-query';
import type {
  GetMySellerFulfillmentsQuery,
  GetMySellerSalesOverviewQuery,
  GetMyStoreProductsQuery,
} from '@/lib/generated';
import {
  FulfillmentStatus,
  useGetMySellerFulfillmentsQuery,
  SellerSalesRange,
  useGetMyStoreQuery,
  useGetMyStoreProductsQuery,
  useGetMySellerSalesOverviewQuery,
  useUpdateSellerFulfillmentStatusMutation,
  useUpdateProductMutation,
  useUpdateStoreMutation,
} from '@/lib/generated';
import ProductFormDrawer from '@/app/components/ProductFormDrawer';
import { formatMoney, multiplyMoney, parseMoneyToMinorUnits, totalMoney } from '@/lib/money';

type SellerProduct = GetMyStoreProductsQuery['myStoreProducts'][number];
type SellerFulfillment = GetMySellerFulfillmentsQuery['mySellerFulfillments'][number];
type SellerSalesOverview = GetMySellerSalesOverviewQuery['mySellerSalesOverview'];

const emptyProducts: SellerProduct[] = [];

function formatSalesDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export default function SellerWorkspacePage() {
  const { data: session, status: sessionStatus } = useSession();
  const isSeller = session?.user?.role === 'SELLER';
  const queryClient = useQueryClient();
  const [storeNameOverride, setStoreNameOverride] = useState<string | null>(null);
  const [storeMessage, setStoreMessage] = useState<string | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);
  const [productActionError, setProductActionError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeSection, setActiveSection] = useState<'catalog' | 'orders' | 'sales'>('catalog');
  const [salesRange, setSalesRange] = useState<SellerSalesRange>(SellerSalesRange.Days_30);
  const [isProductFormOpen, setIsProductFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<SellerProduct | null>(null);

  const storeQuery = useGetMyStoreQuery(undefined, { enabled: isSeller });
  const productsQuery = useGetMyStoreProductsQuery(
    { includeInactive: true },
    { enabled: isSeller },
  );
  const fulfillmentsQuery = useGetMySellerFulfillmentsQuery(undefined, {
    enabled: isSeller && activeSection === 'orders',
  });
  const salesQuery = useGetMySellerSalesOverviewQuery(
    { range: salesRange },
    { enabled: isSeller && activeSection === 'sales' },
  );
  const store = storeQuery.data?.myStore;
  const storeName = storeNameOverride ?? store?.name ?? '';
  const storeErrorMessage = storeQuery.error
    ? storeQuery.error instanceof Error ? storeQuery.error.message : 'Unable to load your store profile.'
    : null;
  const productsErrorMessage = productsQuery.error
    ? productsQuery.error instanceof Error ? productsQuery.error.message : 'Unable to load products.'
    : null;

  const updateStore = useUpdateStoreMutation({
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['GetMyStore'] });
      setStoreError(null);
      setStoreMessage('Store profile saved.');
    },
    onError: (error) => {
      setStoreMessage(null);
      setStoreError(error instanceof Error ? error.message : 'Unable to save store profile.');
    },
  });

  const updateProduct = useUpdateProductMutation({
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['GetMyStoreProducts'] }),
        queryClient.invalidateQueries({ queryKey: ['GetMyStore'] }),
        queryClient.invalidateQueries({ queryKey: ['GetStorefrontProducts'] }),
      ]);
    },
    onError: (error) => {
      setProductActionError(error instanceof Error ? error.message : 'Unable to update product.');
    },
  });

  const updateFulfillment = useUpdateSellerFulfillmentStatusMutation({
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['GetMySellerFulfillments'] });
    },
  });

  const products = productsQuery.data?.myStoreProducts ?? emptyProducts;
  const filteredProducts = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase();
    if (!keyword) return products;
    return products.filter((product) =>
      `${product.name} ${product.category} ${product.description}`.toLocaleLowerCase().includes(keyword),
    );
  }, [products, search]);

  if (sessionStatus === 'loading') {
    return <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-600">Loading seller workspace…</main>;
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-950">
        <section className="mx-auto max-w-xl rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-8 text-center">
          <h1 className="text-2xl font-semibold">Sign in to manage your store</h1>
          <p className="mt-2 text-sm text-neutral-600">Seller tools are available to signed-in seller accounts.</p>
          <Link href="/login" className="mt-6 inline-flex rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800">
            Sign in
          </Link>
        </section>
      </main>
    );
  }

  if (!isSeller) {
    return (
      <main className="min-h-screen bg-[#e9e7e1] px-6 py-16 text-neutral-950">
        <section className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <h1 className="text-2xl font-semibold text-red-900">Seller access required</h1>
          <p className="mt-2 text-sm text-red-800">This workspace is only available to seller accounts.</p>
          <Link href="/products" className="mt-6 inline-flex rounded-full border border-red-300 px-5 py-2.5 text-sm font-semibold text-red-900 hover:bg-red-100">
            Return to products
          </Link>
        </section>
      </main>
    );
  }

  const handleStoreSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStoreMessage(null);
    setStoreError(null);
    const cleanName = storeName.trim();
    if (!cleanName) {
      setStoreError('Store name cannot be empty.');
      return;
    }
    setStoreNameOverride(cleanName);
    updateStore.mutate({ name: cleanName });
  };

  const handleProductStatus = (product: SellerProduct) => {
    setProductActionError(null);
    updateProduct.mutate({ id: product.id, isActive: !product.isActive });
  };

  const openNewProductForm = () => {
    setEditingProduct(null);
    setIsProductFormOpen(true);
  };

  const openEditProductForm = (product: SellerProduct) => {
    setEditingProduct(product);
    setIsProductFormOpen(true);
  };

  const closeProductForm = () => {
    setIsProductFormOpen(false);
    setEditingProduct(null);
  };

  const activeCount = products.filter((product) => product.isActive).length;
  const lowStockCount = products.filter((product) => product.isActive && product.stock <= 5).length;
  const fulfillmentErrorMessage = fulfillmentsQuery.error
    ? fulfillmentsQuery.error instanceof Error
      ? fulfillmentsQuery.error.message
      : 'Unable to load your orders.'
    : updateFulfillment.error instanceof Error
      ? updateFulfillment.error.message
      : null;
  const salesErrorMessage = salesQuery.error
    ? salesQuery.error instanceof Error
      ? salesQuery.error.message
      : 'Unable to load your sales overview.'
    : null;
  const salesOverview: SellerSalesOverview | undefined = salesQuery.data?.mySellerSalesOverview;
  const salesDailyRows = salesOverview?.dailySales ?? [];
  const maxDailyGrossSales = salesDailyRows.reduce((maximum, day) => {
    const amount = parseMoneyToMinorUnits(day.grossSales);
    return amount > maximum ? amount : maximum;
  }, 0n);
  const salesDateLabelStep = Math.max(1, Math.ceil(salesDailyRows.length / 6));

  const nextFulfillmentStatus = (fulfillment: SellerFulfillment) => {
    if (fulfillment.status === FulfillmentStatus.Pending) return FulfillmentStatus.Processing;
    if (fulfillment.status === FulfillmentStatus.Processing) return FulfillmentStatus.Shipped;
    return null;
  };

  const fulfillmentActionLabel = (fulfillment: SellerFulfillment) => {
    if (fulfillment.status === FulfillmentStatus.Pending) return 'Start processing';
    if (fulfillment.status === FulfillmentStatus.Processing) return 'Mark as shipped';
    return null;
  };

  return (
    <main className="min-h-screen bg-[#e9e7e1] text-neutral-950">
      <section className="border-b border-[#d8d5cc] bg-[#f1efe9]">
        <div className="mx-auto max-w-7xl px-6 py-10 sm:px-8 lg:px-10">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Seller workspace</p>
          <div className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
                {store?.name || 'Set up your store'}
              </h1>
              <p className="mt-2 text-sm text-neutral-600">
                Manage your store profile, products, orders, and sales overview in one place.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/account/orders"
                className="inline-flex items-center justify-center rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-semibold text-neutral-900 transition hover:border-neutral-900"
              >
                Orders
              </Link>
              <button
                type="button"
                onClick={openNewProductForm}
                disabled={!store}
                className="inline-flex items-center justify-center rounded-full bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Add product
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-6 py-8 sm:px-8 lg:px-10">
        {storeErrorMessage && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {storeErrorMessage}
          </p>
        )}

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-500">Products</p>
            <p className="mt-3 text-3xl font-semibold">{products.length}</p>
            <p className="mt-1 text-sm text-neutral-500">All listings, including inactive</p>
          </div>
          <div className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-500">Active listings</p>
            <p className="mt-3 text-3xl font-semibold">{activeCount}</p>
            <p className="mt-1 text-sm text-neutral-500">Visible on the storefront</p>
          </div>
          <div className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-500">Low stock</p>
            <p className="mt-3 text-3xl font-semibold">{lowStockCount}</p>
            <p className="mt-1 text-sm text-neutral-500">Active products with 5 or fewer units</p>
          </div>
        </section>

        <div role="tablist" aria-label="Seller workspace sections" className="flex gap-2 border-b border-[#d8d5cc]">
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'catalog'}
            onClick={() => setActiveSection('catalog')}
            className={`border-b-2 px-4 py-3 text-sm font-semibold ${
              activeSection === 'catalog'
                ? 'border-emerald-700 text-emerald-900'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Catalog
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'orders'}
            onClick={() => setActiveSection('orders')}
            className={`border-b-2 px-4 py-3 text-sm font-semibold ${
              activeSection === 'orders'
                ? 'border-emerald-700 text-emerald-900'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Orders
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'sales'}
            onClick={() => setActiveSection('sales')}
            className={`border-b-2 px-4 py-3 text-sm font-semibold ${
              activeSection === 'sales'
                ? 'border-emerald-700 text-emerald-900'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Sales
          </button>
        </div>

        {activeSection === 'catalog' ? (
        <section className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Store profile</p>
              <h2 className="mt-2 text-xl font-semibold">Your storefront identity</h2>
            </div>
            {storeQuery.isLoading ? (
              <p className="mt-6 text-sm text-neutral-500">Loading store profile…</p>
            ) : (
              <form onSubmit={handleStoreSubmit} className="mt-5 space-y-4">
                {storeError && <p role="alert" className="text-sm text-red-700">{storeError}</p>}
                {storeMessage && <p role="status" className="text-sm text-emerald-800">{storeMessage}</p>}
                <div>
                  <label htmlFor="store-name" className="block text-sm font-medium text-neutral-700">Store name</label>
                  <input
                    id="store-name"
                    type="text"
                    required
                    maxLength={100}
                    value={storeName}
                    onChange={(event) => setStoreNameOverride(event.target.value)}
                    className="mt-2 w-full rounded-xl border border-[#d8d5cc] bg-white px-4 py-3 text-sm outline-none transition focus:border-emerald-700 focus:ring-4 focus:ring-emerald-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={updateStore.isPending}
                  className="rounded-full border border-neutral-300 px-4 py-2.5 text-sm font-semibold text-neutral-900 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {updateStore.isPending ? 'Saving…' : store ? 'Save store profile' : 'Create store'}
                </button>
              </form>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0]">
            <div className="flex flex-col gap-4 border-b border-[#d8d5cc] p-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Catalog</p>
                <h2 className="mt-2 text-xl font-semibold">Products and stock</h2>
              </div>
              <input
                type="search"
                aria-label="Search products"
                placeholder="Search products"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full rounded-full border border-[#d8d5cc] bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-700 sm:max-w-xs"
              />
            </div>

            {productActionError && (
              <p role="alert" className="mx-6 mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {productActionError}
              </p>
            )}
            {productsErrorMessage && (
              <p role="alert" className="mx-6 mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {productsErrorMessage}
              </p>
            )}

            {productsQuery.isLoading || storeQuery.isLoading ? (
              <p className="p-10 text-center text-sm text-neutral-500">Loading your product catalog…</p>
            ) : filteredProducts.length === 0 ? (
              <div className="p-10 text-center">
                <h3 className="font-semibold">{search ? 'No matching products' : 'Your catalog is empty'}</h3>
                <p className="mt-1 text-sm text-neutral-500">
                  {search ? 'Try another search term.' : 'Add your first product to start building your storefront.'}
                </p>
                {!search && store && (
                  <button type="button" onClick={openNewProductForm} className="mt-4 text-sm font-semibold text-emerald-800 hover:text-emerald-950">
                    Add your first product
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#d8d5cc] text-xs uppercase tracking-wider text-neutral-500">
                      <th className="px-6 py-4 font-semibold">Product</th>
                      <th className="px-4 py-4 font-semibold">Price</th>
                      <th className="px-4 py-4 font-semibold">Stock</th>
                      <th className="px-4 py-4 font-semibold">Status</th>
                      <th className="px-6 py-4 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5e2d9]">
                    {filteredProducts.map((product) => (
                      <tr key={product.id}>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-neutral-950">{product.name}</p>
                          <p className="mt-1 max-w-xs truncate text-xs text-neutral-500">{product.category}</p>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">{formatMoney(product.price)}</td>
                        <td className="px-4 py-4 whitespace-nowrap">{product.stock} units</td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                            !product.isActive
                              ? 'bg-neutral-200 text-neutral-700'
                              : product.stock === 0
                                ? 'bg-red-100 text-red-800'
                                : product.stock <= 5
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {!product.isActive ? 'Inactive' : product.stock === 0 ? 'Out of stock' : product.stock <= 5 ? 'Low stock' : 'Active'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex justify-end gap-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditProductForm(product)}
                              className="font-semibold text-emerald-800 hover:text-emerald-950"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={updateProduct.isPending}
                              onClick={() => handleProductStatus(product)}
                              className="font-semibold text-neutral-600 hover:text-neutral-950 disabled:opacity-50"
                            >
                              {product.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
        ) : activeSection === 'orders' ? (
          <section aria-label="Seller orders" className="space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Fulfillment</p>
              <h2 className="mt-2 text-xl font-semibold">Orders for your store</h2>
              <p className="mt-1 text-sm text-neutral-600">
                Only items sold by your store appear here. Updating fulfillment does not change the buyer’s overall order status.
              </p>
            </div>

            {fulfillmentErrorMessage && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                {fulfillmentErrorMessage}
              </p>
            )}

            {fulfillmentsQuery.isLoading ? (
              <p className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-10 text-center text-sm text-neutral-500">
                Loading your orders…
              </p>
            ) : fulfillmentsQuery.data?.mySellerFulfillments.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {fulfillmentsQuery.data.mySellerFulfillments.map((fulfillment) => {
                  const nextStatus = nextFulfillmentStatus(fulfillment);
                  const actionLabel = fulfillmentActionLabel(fulfillment);
                  const fulfillmentTotal = totalMoney(fulfillment.items.map((item) => ({
                    amount: item.price,
                    quantity: item.quantity,
                  })));

                  return (
                    <article
                      key={fulfillment.id}
                      className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
                            Order {fulfillment.orderId}
                          </p>
                          <p className="mt-2 text-sm text-neutral-600">
                            Placed {new Date(fulfillment.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
                          {fulfillment.status.toLowerCase()}
                        </span>
                      </div>

                      <ul className="mt-5 divide-y divide-[#e5e2d9] border-y border-[#e5e2d9]">
                        {fulfillment.items.map((item) => (
                          <li key={item.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                            <span className="text-neutral-800">
                              {item.product.name}
                              <span className="ml-2 text-neutral-500">× {item.quantity}</span>
                            </span>
                            <span className="shrink-0 font-medium">
                              {multiplyMoney(item.price, item.quantity)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm font-semibold">
                          Store items: {fulfillmentTotal}
                        </p>
                        {nextStatus && actionLabel && (
                          <button
                            type="button"
                            disabled={updateFulfillment.isPending}
                            onClick={() => updateFulfillment.mutate({
                              id: fulfillment.id,
                              status: nextStatus,
                            })}
                            className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {updateFulfillment.isPending ? 'Saving…' : actionLabel}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#c9c5bb] bg-[#f8f6f0] px-6 py-14 text-center">
                <h3 className="font-semibold">No store orders yet</h3>
                <p className="mt-2 text-sm text-neutral-500">
                  Orders containing your products will appear here after checkout.
                </p>
              </div>
            )}
          </section>
        ) : (
          <section aria-label="Seller sales overview" className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Sales overview</p>
                <h2 className="mt-2 text-xl font-semibold">Your store performance</h2>
                <p className="mt-1 max-w-2xl text-sm text-neutral-600">
                  Gross order value from non-cancelled store orders. This is not confirmed paid revenue and does not subtract fees.
                </p>
              </div>
              <div className="flex gap-2" aria-label="Sales date range">
                {([
                  [SellerSalesRange.Days_7, '7 days'],
                  [SellerSalesRange.Days_30, '30 days'],
                  [SellerSalesRange.Days_90, '90 days'],
                ] as const).map(([range, label]) => (
                  <button
                    key={range}
                    type="button"
                    aria-pressed={salesRange === range}
                    onClick={() => setSalesRange(range)}
                    className={`rounded-full border px-3 py-2 text-sm font-semibold transition ${
                      salesRange === range
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-[#d8d5cc] bg-[#f8f6f0] text-neutral-700 hover:bg-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {salesErrorMessage && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                {salesErrorMessage}
              </p>
            )}

            {salesQuery.isLoading ? (
              <p className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-10 text-center text-sm text-neutral-500">
                Loading your sales overview…
              </p>
            ) : salesOverview ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    ['Gross sales', formatMoney(salesOverview.summary.grossSales), 'Before fees and payment reconciliation'],
                    ['Store orders', salesOverview.summary.orderCount.toLocaleString('en-IN'), 'Non-cancelled seller fulfillments'],
                    ['Units sold', salesOverview.summary.unitsSold.toLocaleString('en-IN'), 'Across your products'],
                    ['Avg. store order', formatMoney(salesOverview.summary.averageOrderValue), 'Gross sales divided by store orders'],
                  ].map(([label, value, caption]) => (
                    <article key={label} className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5">
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">{label}</p>
                      <p className="mt-3 text-2xl font-semibold">{value}</p>
                      <p className="mt-1 text-xs text-neutral-500">{caption}</p>
                    </article>
                  ))}
                </div>

                <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                  <article className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-6">
                    <h3 className="font-semibold">Daily gross sales</h3>
                    <p className="mt-1 text-sm text-neutral-500">UTC calendar days · {salesRange.replace('DAYS_', '')}-day view</p>
                    <div className="mt-6 overflow-x-auto">
                      <div
                        role="img"
                        aria-label="Daily gross sales bar chart"
                        className="flex h-48 min-w-[700px] items-end gap-1 border-b border-[#d8d5cc] px-1"
                        style={{ minWidth: `${Math.max(700, salesDailyRows.length * 14)}px` }}
                      >
                        {salesDailyRows.map((day, index) => {
                          const showDate = index % salesDateLabelStep === 0 || index === salesDailyRows.length - 1;
                          const dayGrossSales = parseMoneyToMinorUnits(day.grossSales);
                          const barHeight = dayGrossSales > 0n && maxDailyGrossSales > 0n
                            ? Math.max(4, Number(dayGrossSales * 100n / maxDailyGrossSales))
                            : 0;
                          return (
                            <div
                              key={day.date}
                              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                              title={`${formatSalesDay(day.date)}: ${formatMoney(day.grossSales)}`}
                            >
                              <div
                                className="w-full max-w-8 rounded-t bg-emerald-700"
                                style={{ height: `${barHeight}%` }}
                              />
                              <span className="h-7 pt-2 text-[10px] text-neutral-500">
                                {showDate ? formatSalesDay(day.date) : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    {!salesOverview.summary.orderCount && (
                      <p className="mt-4 text-sm text-neutral-500">No sales in this period yet.</p>
                    )}
                  </article>

                  <article className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-6">
                    <h3 className="font-semibold">Best-selling products</h3>
                    {salesOverview.topProducts.length ? (
                      <ol className="mt-4 divide-y divide-[#e5e2d9]">
                        {salesOverview.topProducts.map((product, index) => (
                          <li key={product.productId} className="flex items-start justify-between gap-3 py-3">
                            <div className="flex min-w-0 gap-3">
                              <span className="text-sm font-semibold text-neutral-400">{index + 1}</span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{product.productName}</p>
                                <p className="mt-1 text-xs text-neutral-500">
                                  {product.unitsSold.toLocaleString('en-IN')} units
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 text-sm font-semibold">
                              {formatMoney(product.grossSales)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-4 text-sm text-neutral-500">Your best-selling products will appear here after your first sale.</p>
                    )}
                  </article>
                </div>
              </>
            ) : null}
          </section>
        )}
      </div>

      <ProductFormDrawer
        key={isProductFormOpen ? editingProduct?.id ?? 'new' : 'closed'}
        isOpen={isProductFormOpen}
        onClose={closeProductForm}
        product={editingProduct}
        imageUploadEnabled
      />
    </main>
  );
}
