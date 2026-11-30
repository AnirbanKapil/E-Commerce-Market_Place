'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { GetProductsQuery } from '@/lib/generated';
import {
  useCreateProductMutation,
  useUpdateProductMutation,
} from '@/lib/generated';

type EditableProduct = GetProductsQuery['products'][number];

interface ProductFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  product?: EditableProduct | null;
}

const emptyForm = {
  name: '',
  description: '',
  category: '',
  price: '',
  imageUrl: '',
  stock: '',
};

function getInitialForm(product?: EditableProduct | null) {
  if (!product) return emptyForm;
  return {
    name: product.name,
    description: product.description,
    category: product.category,
    price: String(product.price),
    imageUrl: product.imageUrl ?? '',
    stock: String(product.stock),
  };
}

export default function ProductFormDrawer({
  isOpen,
  onClose,
  product,
}: ProductFormDrawerProps) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState(() => getInitialForm(product));
  const [validationError, setValidationError] = useState<string | null>(null);

  const onSaved = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['GetProducts'] }),
      queryClient.invalidateQueries({ queryKey: ['GetMyStore'] }),
      queryClient.invalidateQueries({ queryKey: ['GetStorefrontProducts'] }),
    ]);
    onClose();
  };

  const createMutation = useCreateProductMutation({ onSuccess: onSaved });
  const updateMutation = useUpdateProductMutation({ onSuccess: onSaved });
  const isPending = createMutation.isPending || updateMutation.isPending;
  const mutationError = product ? updateMutation.error : createMutation.error;

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);

    const name = formData.name.trim();
    const description = formData.description.trim();
    const category = formData.category.trim();
    const price = Number(formData.price);
    const stock = Number(formData.stock);

    if (!name || !description || !category) {
      setValidationError('Name, description, and category are required.');
      return;
    }
    if (!formData.price.trim() || !Number.isFinite(price) || price < 0) {
      setValidationError('Enter a valid non-negative price.');
      return;
    }
    if (!formData.stock.trim() || !Number.isInteger(stock) || stock < 0) {
      setValidationError('Stock must be a non-negative whole number.');
      return;
    }

    const imageUrl = formData.imageUrl.trim() || null;
    if (product) {
      updateMutation.mutate({
        id: product.id,
        name,
        description,
        category,
        price,
        stock,
        imageUrl,
      });
    } else {
      createMutation.mutate({
        name,
        description,
        category,
        price,
        stock,
        imageUrl,
      });
    }
  };

  const error = validationError ?? (
    mutationError instanceof Error ? mutationError.message : null
  );

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <button
        type="button"
        aria-label="Close product form"
        className="absolute inset-0 bg-black/50 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="absolute inset-y-0 right-0 flex max-w-full pl-10">
        <div className="w-screen max-w-md overflow-y-auto bg-white p-6 text-neutral-900 shadow-xl">
          <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
            <h2 className="text-lg font-semibold">
              {product ? 'Edit product' : 'Add product'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="text-neutral-400 hover:text-neutral-700"
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {error}
              </p>
            )}

            <div>
              <label htmlFor="product-name" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Product name</label>
              <input
                id="product-name"
                type="text"
                required
                value={formData.name}
                onChange={(event) => setFormData({ ...formData, name: event.target.value })}
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="product-description" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Description</label>
              <textarea
                id="product-description"
                required
                rows={3}
                value={formData.description}
                onChange={(event) => setFormData({ ...formData, description: event.target.value })}
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="product-category" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Category</label>
              <input
                id="product-category"
                type="text"
                required
                value={formData.category}
                onChange={(event) => setFormData({ ...formData, category: event.target.value })}
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="product-price" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Price (INR)</label>
                <input
                  id="product-price"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={formData.price}
                  onChange={(event) => setFormData({ ...formData, price: event.target.value })}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="product-stock" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Stock</label>
                <input
                  id="product-stock"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={formData.stock}
                  onChange={(event) => setFormData({ ...formData, stock: event.target.value })}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="product-image" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Image URL (optional)</label>
              <input
                id="product-image"
                type="url"
                value={formData.imageUrl}
                onChange={(event) => setFormData({ ...formData, imageUrl: event.target.value })}
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? 'Saving…' : product ? 'Save changes' : 'Add product'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
