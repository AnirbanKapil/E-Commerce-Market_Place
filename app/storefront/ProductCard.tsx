
'use client';

import Image from 'next/image';
import { Product } from '@/lib/generated';
import Link from 'next/link';
import { getErrorMessage, useAddToCart } from './cartApi';
import { formatMoney, parseMoneyToMinorUnits } from '@/lib/money';

interface ProductCardProps {
 
  product: Pick<Product, 'id' | 'slug' | 'name' | 'brand' | 'description' | 'price' | 'originalPrice' | 'imageUrl' | 'stock'>;
}

export default function ProductCard({ product }: ProductCardProps) {
  const addToCart = useAddToCart();
  const isOutOfStock = product.stock <= 0;
  const hasDiscount = product.originalPrice != null &&
    parseMoneyToMinorUnits(product.originalPrice) > parseMoneyToMinorUnits(product.price);

  return (
    <div className="group relative flex flex-col bg-[#f8f6f0] transition-all">
      {/* Product Image Container */}
      <Link
        href={`/products/${product.slug}`}
        aria-label={`View ${product.name} details`}
        className="relative block aspect-square w-full overflow-hidden bg-[#eeece6]"
      >
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt={product.name}
            fill
            unoptimized
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover object-center transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div aria-hidden="true" className="flex h-full items-center justify-center bg-[linear-gradient(135deg,#e4e1d8,#f1efe9)] text-5xl font-semibold text-neutral-400">
            {product.name.charAt(0).toUpperCase()}
          </div>
        )}
        {isOutOfStock && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-xs">
            <span className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white">
              Out Of Stock
            </span>
          </div>
        )}
      </Link>

      {/* Product Content Specifications */}
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-base font-semibold text-neutral-950 line-clamp-1">
          <Link href={`/products/${product.slug}`} className="hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-emerald-700">
          {product.name}
          </Link>
        </h3>
        {product.brand && <p className="mt-1 text-xs font-medium text-neutral-500">{product.brand}</p>}
        <p className="mt-2 text-sm leading-5 text-neutral-500 line-clamp-2 flex-1">
          {product.description}
        </p>
        
        <div className="mt-4 flex items-center justify-between">
          <span className="text-lg font-semibold text-neutral-950">
            {formatMoney(product.price)}
          </span>
          {hasDiscount && (
            <span className="text-sm text-neutral-500 line-through">{formatMoney(product.originalPrice!)}</span>
          )}
          <button
            onClick={() => addToCart.mutate({ productId: product.id, quantity: 1 })}
            disabled={isOutOfStock || addToCart.isPending}
            className="rounded-full bg-neutral-950 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {addToCart.isPending ? 'Adding…' : 'Add to Cart'}
          </button>
        </div>
        {addToCart.isError && (
          <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
            {getErrorMessage(addToCart.error)}{' '}
            <Link className="underline" href="/login?callbackUrl=/products">Sign in</Link>
          </p>
        )}
      </div>
    </div>
  );
}
