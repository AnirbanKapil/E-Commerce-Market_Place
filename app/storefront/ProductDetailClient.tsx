'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useGetProductQuery } from '@/lib/generated';
import { getErrorMessage, useAddToCart } from './cartApi';
import { formatMoney, parseMoneyToMinorUnits } from '@/lib/money';

interface ProductDetailClientProps {
  productId: string;
}

export default function ProductDetailClient({ productId }: ProductDetailClientProps) {
  const [quantity, setQuantity] = useState(1);
  const [addedToCart, setAddedToCart] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [activeModelIndex, setActiveModelIndex] = useState(0);
  useEffect(() => {
    void import('@google/model-viewer');
  }, []);
  const { data, isLoading, error } = useGetProductQuery({ id: productId });
  const addToCart = useAddToCart();
  const product = data?.product;

  if (isLoading) {
    return (
      <main className="mx-auto min-h-[60vh] max-w-7xl px-6 py-12 sm:px-8 lg:px-8">
        <div className="grid animate-pulse gap-10 md:grid-cols-2">
          <div className="aspect-square rounded-3xl bg-[#dedbd2]" />
          <div className="space-y-5 py-4">
            <div className="h-4 w-1/4 rounded bg-[#dedbd2]" />
            <div className="h-10 w-3/4 rounded bg-[#dedbd2]" />
            <div className="h-6 w-1/3 rounded bg-[#dedbd2]" />
            <div className="h-24 rounded bg-[#dedbd2]" />
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto min-h-[60vh] max-w-7xl px-6 py-12 sm:px-8 lg:px-8">
        <div role="alert" className="rounded-2xl border border-red-200 bg-[#f8ece8] p-6 text-sm text-red-800">
          {getErrorMessage(error)}
        </div>
        <Link href="/products" className="mt-6 inline-flex text-sm font-semibold text-neutral-700 underline underline-offset-4">
          Back to products
        </Link>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="mx-auto min-h-[60vh] max-w-7xl px-6 py-12 sm:px-8 lg:px-8">
        <div className="rounded-2xl border border-dashed border-[#c9c5bb] bg-[#f8f6f0] px-6 py-16 text-center">
          <h1 className="text-2xl font-semibold text-neutral-950">Product not found</h1>
          <p className="mt-2 text-sm text-neutral-500">This product may have been removed or is no longer available.</p>
          <Link href="/products" className="mt-6 inline-flex rounded-full bg-neutral-950 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700">
            Browse products
          </Link>
        </div>
      </main>
    );
  }

  const isOutOfStock = product.stock <= 0;
  const productImages = product.media.filter((media) => media.mediaType === 'IMAGE');
  const productModels = product.media.filter((media) => media.mediaType === 'MODEL_3D');
  const activeModel = productModels[activeModelIndex];
  const activeImageUrl = productImages[activeImageIndex]?.url ?? product.imageUrl;
  const hasDiscount = product.originalPrice != null &&
    parseMoneyToMinorUnits(product.originalPrice) > parseMoneyToMinorUnits(product.price);
  const isAtStockLimit = quantity >= product.stock;
  const handleAddToCart = () => {
    setAddedToCart(false);
    addToCart.mutate(
      { productId: product.id, quantity: Math.min(quantity, product.stock) },
      { onSuccess: () => setAddedToCart(true) },
    );
  };
  const addToCartError = addToCart.isError ? getErrorMessage(addToCart.error) : null;
  const needsSignIn = addToCartError?.toLowerCase().includes('authenticated');

  return (
    <main className="mx-auto min-h-[70vh] max-w-7xl px-6 py-8 sm:px-8 lg:px-8 lg:py-12">
      <Link href="/products" className="inline-flex items-center gap-2 text-sm font-medium text-neutral-500 transition hover:text-emerald-700">
        <span aria-hidden="true">←</span>
        All products
      </Link>

      <div className="mt-7 grid gap-8 md:grid-cols-2 md:gap-12">
        <div>
          <div className="relative aspect-square overflow-hidden rounded-3xl border border-[#d8d5cc] bg-[#eeece6]">
            {activeModel ? (
              <model-viewer
                src={activeModel.url}
                alt={`${product.name} 3D model`}
                camera-controls
                auto-rotate
                ar
                className="h-full w-full"
              />
            ) : activeImageUrl ? (
              <Image
                src={activeImageUrl}
                alt={product.name}
                fill
                priority
                unoptimized
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover"
              />
            ) : (
              <div aria-hidden="true" className="flex h-full items-center justify-center bg-[linear-gradient(135deg,#e4e1d8,#f1efe9)] text-8xl font-semibold text-neutral-400">
                {product.name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          {productModels.length > 1 ? (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {productModels.map((model, index) => (
                <button
                  key={model.id}
                  type="button"
                  aria-pressed={index === activeModelIndex}
                  onClick={() => setActiveModelIndex(index)}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    index === activeModelIndex ? 'border-emerald-700' : 'border-[#d8d5cc]'
                  }`}
                >
                  Model {index + 1}
                </button>
              ))}
            </div>
          ) : !activeModel && productImages.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {productImages.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  aria-label={`View product image ${index + 1}`}
                  aria-pressed={index === activeImageIndex}
                  onClick={() => setActiveImageIndex(index)}
                  className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border ${
                    index === activeImageIndex ? 'border-emerald-700' : 'border-[#d8d5cc]'
                  }`}
                >
                  <Image src={image.url} alt="" fill unoptimized sizes="64px" className="object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <section className="flex flex-col justify-center py-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">{product.category}</span>
            {product.brand && <span className="text-xs text-neutral-500">{product.brand}</span>}
            {product.store && (
              <span className="text-xs text-neutral-400">Sold by {product.store.name}</span>
            )}
          </div>
          <h1 className="mt-4 text-4xl font-semibold tracking-[-0.045em] text-neutral-950 sm:text-5xl">
            {product.name}
          </h1>
          <p className="mt-5 text-3xl font-semibold tracking-tight text-neutral-950">
            {formatMoney(product.price)}
          </p>
          {hasDiscount && (
            <p className="mt-1 text-lg text-neutral-500 line-through">{formatMoney(product.originalPrice!)}</p>
          )}
          {product.rating != null && (
            <p className="mt-2 text-sm text-neutral-600">
              {product.rating.toFixed(1)} / 5 ({product.reviewCount} reviews)
            </p>
          )}
          <div className="mt-6 border-t border-[#d8d5cc] pt-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-neutral-400">Product details</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-7 text-neutral-600">{product.description}</p>
          </div>

          <div className="mt-7 flex items-center gap-2 text-sm">
            <span className={`h-2.5 w-2.5 rounded-full ${isOutOfStock ? 'bg-red-500' : 'bg-emerald-500'}`} />
            <span className={isOutOfStock ? 'font-medium text-red-700' : 'text-neutral-600'}>
              {isOutOfStock ? 'Out of stock' : `${product.stock} available`}
            </span>
          </div>

          {!isOutOfStock && (
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <label htmlFor="product-quantity" className="sr-only">Quantity</label>
              <div className="flex h-12 w-fit items-center rounded-full border border-[#d8d5cc] bg-[#f8f6f0]">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                  disabled={quantity <= 1}
                  className="h-full w-11 rounded-l-full text-lg text-neutral-600 hover:bg-[#eeece6] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  −
                </button>
                <input
                  id="product-quantity"
                  type="number"
                  min={1}
                  max={product.stock}
                  value={quantity}
                  onChange={(event) => {
                    const nextQuantity = Number.parseInt(event.target.value, 10);
                    if (Number.isFinite(nextQuantity)) {
                      setQuantity(Math.max(1, Math.min(product.stock, nextQuantity)));
                    }
                  }}
                  className="w-12 appearance-none bg-transparent text-center text-sm font-semibold text-neutral-950 outline-none"
                />
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((current) => Math.min(product.stock, current + 1))}
                  disabled={isAtStockLimit}
                  className="h-full w-11 rounded-r-full text-lg text-neutral-600 hover:bg-[#eeece6] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={addToCart.isPending}
                className="min-h-12 flex-1 rounded-full bg-neutral-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
              >
                {addToCart.isPending ? 'Adding to cart…' : 'Add to Cart'}
              </button>
            </div>
          )}

          {addToCartError && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {addToCartError}{' '}
              {needsSignIn && (
                <Link className="font-semibold underline underline-offset-2" href={`/login?callbackUrl=${encodeURIComponent(`/products/${product.slug}`)}`}>
                  Sign in
                </Link>
              )}
            </p>
          )}
          {addedToCart && (
            <p role="status" className="mt-4 text-sm font-medium text-emerald-800">
              Added to cart.{' '}
              <Link href="/cart" className="underline underline-offset-2">View cart</Link>
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
