import { v2 as cloudinary } from 'cloudinary';

export function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const uploadPreset = process.env.CLOUDINARY_SIGNED_UPLOAD_PRESET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary credentials are not configured on the server.');
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  return { cloudName, apiKey, apiSecret, uploadPreset, client: cloudinary };
}

export function getCloudinaryClient() {
  getCloudinaryConfig();
  return cloudinary;
}

export function isCloudinaryProductPublicId(publicId: string, storeId: string): boolean {
  const prefix = `cartvantage/stores/${storeId}/products/`
  const assetId = publicId.startsWith(prefix) ? publicId.slice(prefix.length) : ''
  return /^[0-9a-f-]{36}$/i.test(assetId)
}
