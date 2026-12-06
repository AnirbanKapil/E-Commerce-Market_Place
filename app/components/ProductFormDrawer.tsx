'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useQueryClient } from '@tanstack/react-query';
import type { GetMyStoreProductsQuery } from '@/lib/generated';
import { isValidMoneyInput } from '@/lib/money';
import {
  useCreateProductMutation,
  useUpdateProductMutation,
} from '@/lib/generated';

type EditableProduct = GetMyStoreProductsQuery['myStoreProducts'][number];
const MAX_PRODUCT_IMAGES = 5;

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

interface ProductImageSelection {
  key: string;
  url: string;
  cloudinaryPublicId: string | null;
  file?: File;
  previewUrl?: string;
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
  slug: '',
  brand: '',
  description: '',
  category: '',
  price: '',
  originalPrice: '',
  rating: '',
  reviewCount: '0',
  imageUrl: '',
  cloudinaryPublicId: '',
  stock: '',
};

function getInitialForm(product?: EditableProduct | null) {
  if (!product) return emptyForm;
  return {
    name: product.name,
    slug: product.slug,
    brand: product.brand ?? '',
    description: product.description,
    category: product.category,
    price: product.price,
    originalPrice: product.originalPrice ?? '',
    rating: product.rating == null ? '' : String(product.rating),
    reviewCount: String(product.reviewCount),
    imageUrl: product.imageUrl ?? '',
    cloudinaryPublicId: product.cloudinaryPublicId ?? '',
    stock: String(product.stock),
  };
}

function getInitialImages(product?: EditableProduct | null): ProductImageSelection[] {
  if (!product) return [];
  const images = product.media
    .filter((media) => media.mediaType === 'IMAGE')
    .map((media) => ({
      key: media.id,
      url: media.url,
      cloudinaryPublicId: media.cloudinaryPublicId ?? null,
    }));
  if (images.length || !product.imageUrl) return images;
  return [{
    key: 'legacy-image',
    url: product.imageUrl,
    cloudinaryPublicId: product.cloudinaryPublicId ?? null,
  }];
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
  const [images, setImages] = useState(() => getInitialImages(product));
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const previewUrls = useRef(new Set<string>());

  useEffect(() => () => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrls.current.clear();
  }, []);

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
    const price = formData.price.trim();
    const originalPrice = formData.originalPrice.trim();
    const rating = formData.rating.trim() ? Number(formData.rating) : null;
    const reviewCount = Number(formData.reviewCount);
    const stock = Number(formData.stock);

    if (!name || !description || !category) {
      setValidationError('Name, description, and category are required.');
      return;
    }
    if (!isValidMoneyInput(price)) {
      setValidationError('Enter a valid non-negative price.');
      return;
    }
    if (originalPrice && !isValidMoneyInput(originalPrice)) {
      setValidationError('Enter a valid original price with at most two decimal places.');
      return;
    }
    if (rating != null && (!Number.isFinite(rating) || rating < 0 || rating > 5)) {
      setValidationError('Rating must be between 0 and 5.');
      return;
    }
    if (!Number.isInteger(reviewCount) || reviewCount < 0) {
      setValidationError('Review count must be a non-negative whole number.');
      return;
    }
    if (!formData.stock.trim() || !Number.isInteger(stock) || stock < 0) {
      setValidationError('Stock must be a non-negative whole number.');
      return;
    }

    const hasPendingUploads = images.some((image) => image.file)
    if (hasPendingUploads && !imageUploadEnabled) {
      setValidationError('Image uploads are only available in the seller workspace.');
      return;
    }

    const uploadedImages: UploadedImage[] = [];
    setIsUploadingImage(hasPendingUploads);
    try {
      const productImages = [];
      for (const image of images) {
        if (image.file) {
          const uploaded = await uploadProductImage(image.file);
          uploadedImages.push(uploaded);
          productImages.push({
            url: uploaded.secureUrl,
            cloudinaryPublicId: uploaded.publicId,
          });
        } else {
          productImages.push({
            url: image.url,
            cloudinaryPublicId: image.cloudinaryPublicId,
          });
        }
      }
      const primaryImage = productImages[0];
      const productInput = {
        name,
        slug: formData.slug.trim() || undefined,
        brand: formData.brand.trim() || null,
        description,
        category,
        price,
        originalPrice: originalPrice || null,
        rating,
        reviewCount,
        stock,
        imageUrl: imageUploadEnabled ? primaryImage?.url ?? null : formData.imageUrl.trim() || null,
        cloudinaryPublicId: imageUploadEnabled
          ? primaryImage?.cloudinaryPublicId ?? null
          : formData.cloudinaryPublicId || null,
        ...(imageUploadEnabled ? { images: productImages } : {}),
      };

      if (product) {
        await updateMutation.mutateAsync({ id: product.id, ...productInput });
      } else {
        await createMutation.mutateAsync(productInput);
      }
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : 'Unable to save product.');
      let cleanupErrorMessage: string | null = null;
      for (const uploadedImage of uploadedImages) {
        try {
          await deleteUnattachedProductImage(uploadedImage.publicId);
        } catch (cleanupError) {
          console.error('Unable to clean up an unused Cloudinary product image.', cleanupError);
          cleanupErrorMessage ??= cleanupError instanceof Error
            ? cleanupError.message
            : 'An uploaded image could not be removed.';
        }
      }
      if (cleanupErrorMessage) {
        setValidationError(`${cleanupErrorMessage} Contact support if it remains in Cloudinary.`);
      }
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleImageSelection = (fileList: FileList | null) => {
    setValidationError(null);
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    if (images.length + files.length > MAX_PRODUCT_IMAGES) {
      const remainingImages = MAX_PRODUCT_IMAGES - images.length;
      setValidationError(`You can add up to ${remainingImages} more image${remainingImages === 1 ? '' : 's'}.`);
      return;
    }
    if (files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
      setValidationError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (files.some((file) => file.size > 10 * 1024 * 1024)) {
      setValidationError('Images must be 10 MB or smaller.');
      return;
    }

    const additions = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      return {
        key: previewUrl,
        url: previewUrl,
        cloudinaryPublicId: null,
        file,
        previewUrl,
      };
    });
    setImages((current) => [...current, ...additions]);
  };

  const handleRemoveImage = (key: string) => {
    const image = images.find((item) => item.key === key);
    if (image?.previewUrl) {
      URL.revokeObjectURL(image.previewUrl);
      previewUrls.current.delete(image.previewUrl);
    }
    setImages((current) => current.filter((item) => item.key !== key));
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
              <label htmlFor="product-slug" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">URL slug (optional)</label>
              <input
                id="product-slug"
                type="text"
                value={formData.slug}
                onChange={(event) => setFormData({ ...formData, slug: event.target.value })}
                placeholder="Generated from the product name"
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

            <div>
              <label htmlFor="product-brand" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Brand (optional)</label>
              <input
                id="product-brand"
                type="text"
                value={formData.brand}
                onChange={(event) => setFormData({ ...formData, brand: event.target.value })}
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="product-price" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Price (USD)</label>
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
                <label htmlFor="product-original-price" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Original price (optional)</label>
                <input
                  id="product-original-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.originalPrice}
                  onChange={(event) => setFormData({ ...formData, originalPrice: event.target.value })}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="product-rating" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Rating (optional, 0-5)</label>
                <input
                  id="product-rating"
                  type="number"
                  min="0"
                  max="5"
                  step="0.1"
                  value={formData.rating}
                  onChange={(event) => setFormData({ ...formData, rating: event.target.value })}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="product-review-count" className="block text-xs font-semibold uppercase tracking-wider text-neutral-600">Review count</label>
                <input
                  id="product-review-count"
                  type="number"
                  min="0"
                  step="1"
                  value={formData.reviewCount}
                  onChange={(event) => setFormData({ ...formData, reviewCount: event.target.value })}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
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
                  Product images (optional)
                </label>
                {images.length > 0 && (
                  <ul className="mt-2 grid grid-cols-3 gap-2">
                    {images.map((image, index) => (
                      <li key={image.key} className="relative">
                        <Image
                          src={image.url}
                          alt={`Product image ${index + 1}`}
                          width={128}
                          height={128}
                          unoptimized
                          className="h-24 w-full rounded-lg border border-neutral-200 object-cover"
                        />
                        <button
                          type="button"
                          aria-label={`Remove product image ${index + 1}`}
                          onClick={() => handleRemoveImage(image.key)}
                          className="absolute right-1 top-1 rounded-full bg-white/90 px-2 py-1 text-xs font-medium text-red-700 shadow hover:bg-white"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <input
                  id="product-image-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={images.length >= MAX_PRODUCT_IMAGES}
                  onChange={(event) => {
                    handleImageSelection(event.target.files);
                    event.target.value = '';
                  }}
                  className="mt-2 block w-full text-sm text-neutral-700 file:mr-3 file:rounded-full file:border-0 file:bg-emerald-50 file:px-4 file:py-2 file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100"
                />
                <p className="mt-1 text-xs text-neutral-500">
                  {images.length} of {MAX_PRODUCT_IMAGES} images. JPG, PNG, or WebP, up to 10 MB each.
                </p>
                {isUploadingImage && (
                  <p role="status" className="mt-2 text-sm text-neutral-600">Uploading images…</p>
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
