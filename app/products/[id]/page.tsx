import type { Metadata } from 'next';
import ProductDetailClient from '@/app/storefront/ProductDetailClient';

interface ProductPageProps {
  params: Promise<{ id: string }>;
}

export const metadata: Metadata = {
  title: 'Product details | Cartvantage',
  description: 'View product details and add items to your Cartvantage cart.',
};

export default async function ProductPage({ params }: ProductPageProps) {
  const { id } = await params;

  return <ProductDetailClient key={id} productId={id} />;
}
