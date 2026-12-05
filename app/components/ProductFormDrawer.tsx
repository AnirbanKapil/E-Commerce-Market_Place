'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useQueryClient } from '@tanstack/react-query';
import type { GetProductsQuery } from '@/lib/generated';
import {
  useCreateProductMutation,
  useUpdateProductMutation,
} from '@/lib/generated';

type EditableProduct = GetProductsQuery['products'][number];

interface SignedImageUpload {
  cloudName: string;
  apiKey: string;
  uploadPreset: string;
  publicId: string;
  timestamp: number;
  overwrite: boolean;
  signature: string;
  assetFolder: string;
}

interface UploadedImage {
  secureUrl: string;
  publicId: string;
}

async function getResponseError(response: Response, fallback: string): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  if (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof body.error === 'string'
  ) {
    return body.error;
  }
  return fallback;
}

async function uploadProductImage(file: File): Promise<UploadedImage> {
  const signatureResponse = await fetch('/api/seller/product-image', { method: 'POST' });
  if (!signatureResponse.ok) {
    throw new Error(await getResponseError(signatureResponse, 'Unable to prepare product image upload.'));
  }
  const signedUpload = await signatureResponse.json() as SignedImageUpload;
  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', signedUpload.apiKey);
  formData.append('timestamp', String(signedUpload.timestamp));
  formData.append('signature', signedUpload.signature);
  formData.append('public_id', signedUpload.publicId);
  formData.append('upload_preset', signedUpload.uploadPreset);
  formData.append('overwrite', String(signedUpload.overwrite));
  formData.append('asset_folder', signedUpload.assetFolder);

  const uploadResponse = await fetch(
    `https://api.cloudinary.com/v1_1/${signedUpload.cloudName}/image/upload`,
    { method: 'POST', body: formData },
  );
  const body: unknown = await uploadResponse.json().catch(() => null);
  if (!uploadResponse.ok) {
    const message = typeof body === 'object' && body !== null &&
      'error' in body && typeof body.error === 'object' && body.error !== null &&
      'message' in body.error && typeof body.error.message === 'string'
      ? body.error.message
      : 'Cloudinary could not upload this image.';
    throw new Error(message);
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    !('secure_url' in body) ||
    typeof body.secure_url !== 'string' ||
    !('public_id' in body) ||
    body.public_id !== signedUpload.publicId
  ) {
    throw new Error('Cloudinary returned an invalid image upload result.');
  }

  return { secureUrl: body.secure_url, publicId: body.public_id };
}

async function deleteUnattachedProductImage(publicId: string): Promise<void> {
  const response = await fetch('/api/seller/product-image', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicId }),
  });
  if (!response.ok) {
    throw new Error(await getResponseError(response, 'Unable to clean up the unused product image.'));
  }
}

interface ProductFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  product?: EditableProduct | null;
  imageUploadEnabled?: boolean;
}

const emptyForm = {
  name: '',
  description: '',
  category: '',
  price: '',
  imageUrl: '',
  cloudinaryPublicId: '',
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
    cloudinaryPublicId: product.cloudinaryPublicId ?? '',
    stock: String(product.stock),
  };
}

export default function ProductFormDrawer({
  isOpen,
  onClose,
  product,
  imageUploadEnabled = false,
}: ProductFormDrawerProps) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState(() => getInitialForm(product));
  const [validationError, setValidationError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [removeImage, setRemoveImage] = useState(false);

  useEffect(() => () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
  }, [imagePreviewUrl]);

  const onSaved = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['GetProducts'] }),
      queryClient.invalidateQueries({ queryKey: ['GetMyStoreProducts'] }),
      queryClient.invalidateQueries({ queryKey: ['GetMyStore'] }),
      queryClient.invalidateQueries({ queryKey: ['GetStorefrontProducts'] }),
    ]);
    onClose();
  };

  const createMutation = useCreateProductMutation({ onSuccess: onSaved });
  const updateMutation = useUpdateProductMutation({ onSuccess: onSaved });
  const isPending = createMutation.isPending || updateMutation.isPending || isUploadingImage;
  const mutationError = product ? updateMutation.error : createMutation.error;

  if (!isOpen) return null;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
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

    if (selectedImage && !imageUploadEnabled) {
      setValidationError('Image uploads are only available in the seller workspace.');
      return;
    }

    let uploadedImage: UploadedImage | null = null;
    setIsUploadingImage(Boolean(selectedImage));
    try {
      if (selectedImage) uploadedImage = await uploadProductImage(selectedImage);

      const imageUrl = removeImage
        ? null
        : uploadedImage?.secureUrl ?? (formData.imageUrl.trim() || null);
      const cloudinaryPublicId = removeImage
        ? null
        : uploadedImage?.publicId ?? (formData.cloudinaryPublicId || null);
      const productInput = {
        name,
        description,
        category,
        price,
        stock,
        imageUrl,
        cloudinaryPublicId,
      };

      if (product) {
        await updateMutation.mutateAsync({ id: product.id, ...productInput });
      } else {
        await createMutation.mutateAsync(productInput);
      }
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : 'Unable to save product.');
      if (uploadedImage) {
        try {
          await deleteUnattachedProductImage(uploadedImage.publicId);
        } catch (cleanupError) {
          console.error('Unable to clean up an unused Cloudinary product image.', cleanupError);
          setValidationError(
            `${cleanupError instanceof Error ? cleanupError.message : 'The uploaded image could not be removed.'} Contact support if it remains in Cloudinary.`,
          );
        }
      }
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleImageSelection = (file: File | undefined) => {
    setValidationError(null);
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setValidationError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setValidationError('Images must be 10 MB or smaller.');
      return;
    }
    setSelectedImage(file);
    setImagePreviewUrl(URL.createObjectURL(file));
    setRemoveImage(false);
  };

  const handleRemoveImage = () => {
    setSelectedImage(null);
    setImagePreviewUrl(null);
    setRemoveImage(true);
    setValidationError(null);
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

            {imageUploadEnabled ? (
              <div>
                <label htmlFor="product-image-file" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">
                  Product image (optional)
                </label>
                {!removeImage && (imagePreviewUrl || formData.imageUrl) && (
                  <Image
                    src={imagePreviewUrl ?? formData.imageUrl}
                    alt="Product image preview"
                    width={128}
                    height={128}
                    unoptimized
                    className="mt-2 h-32 w-32 rounded-lg border border-neutral-200 object-cover"
                  />
                )}
                <input
                  id="product-image-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => handleImageSelection(event.target.files?.[0])}
                  className="mt-2 block w-full text-sm text-neutral-700 file:mr-3 file:rounded-full file:border-0 file:bg-emerald-50 file:px-4 file:py-2 file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100"
                />
                <p className="mt-1 text-xs text-neutral-500">
                  One JPG, PNG, or WebP image up to 10 MB.
                </p>
                {!removeImage && (formData.imageUrl || imagePreviewUrl) && (
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="mt-2 text-sm font-medium text-red-700 hover:text-red-900"
                  >
                    Remove image
                  </button>
                )}
                {isUploadingImage && (
                  <p role="status" className="mt-2 text-sm text-neutral-600">Uploading image…</p>
                )}
              </div>
            ) : (
              <div>
                <label htmlFor="product-image" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Image URL (optional)</label>
                <input
                  id="product-image"
                  type="url"
                  value={formData.imageUrl}
                  onChange={(event) => setFormData({
                    ...formData,
                    imageUrl: event.target.value,
                    cloudinaryPublicId: event.target.value === formData.imageUrl
                      ? formData.cloudinaryPublicId
                      : '',
                  })}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            )}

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
