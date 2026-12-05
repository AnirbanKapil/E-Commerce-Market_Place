import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';
import prisma from '@/lib/prisma';
import {
  getCloudinaryConfig,
  getCloudinaryClient,
  isCloudinaryProductPublicId,
} from '@/lib/cloudinary';

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sign in to upload a product image.' }, { status: 401 });
  }
  if (session.user.role !== 'SELLER') {
    return NextResponse.json({ error: 'Only sellers can upload product images.' }, { status: 403 });
  }

  const store = await prisma.store.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });
  if (!store) {
    return NextResponse.json({ error: 'Your seller store could not be found.' }, { status: 404 });
  }

  try {
    const config = getCloudinaryConfig();
    if (!config.uploadPreset) {
      return NextResponse.json(
        { error: 'Cloudinary signed upload preset is not configured.' },
        { status: 503 },
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const assetFolder = 'cartvantage';
    const publicId = `cartvantage/stores/${store.id}/products/${randomUUID()}`;
    const signedParams = {
      timestamp,
      public_id: publicId,
      upload_preset: config.uploadPreset,
      overwrite: false,
      asset_folder: assetFolder,
    };
    return NextResponse.json({
      cloudName: config.cloudName,
      apiKey: config.apiKey,
      uploadPreset: config.uploadPreset,
      publicId,
      timestamp,
      assetFolder,
      overwrite: false,
      signature: config.client.utils.api_sign_request(signedParams, config.apiSecret),
    }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Unable to prepare signed Cloudinary product image upload.', error);
    return NextResponse.json(
      { error: 'Product image uploads are not configured correctly.' },
      { status: 503 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || session.user.role !== 'SELLER') {
    return NextResponse.json({ error: 'Only signed-in sellers can remove product images.' }, { status: 403 });
  }

  let publicId: unknown;
  try {
    const body: unknown = await request.json();
    publicId = typeof body === 'object' && body !== null && 'publicId' in body
      ? body.publicId
      : undefined;
  } catch {
    return NextResponse.json({ error: 'Invalid image cleanup request.' }, { status: 400 });
  }

  if (typeof publicId !== 'string') {
    return NextResponse.json({ error: 'A Cloudinary public ID is required.' }, { status: 400 });
  }

  const store = await prisma.store.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });
  if (!store || !isCloudinaryProductPublicId(publicId, store.id)) {
    return NextResponse.json({ error: 'This image does not belong to your store.' }, { status: 403 });
  }

  const attachedImage = await prisma.productMedia.findFirst({
    where: {
      publicId,
      provider: 'CLOUDINARY',
      product: { is: { storeId: store.id } },
    },
    select: { id: true },
  });
  if (attachedImage) {
    return NextResponse.json(
      { error: 'This image is already attached to a product and cannot be cleaned up as an upload failure.' },
      { status: 409 },
    );
  }

  try {
    const cloudinary = getCloudinaryClient();
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      type: 'upload',
      invalidate: true,
    });
    if (result.result !== 'ok' && result.result !== 'not found') {
      console.error('Cloudinary returned an unsuccessful product image cleanup result.', result);
      return NextResponse.json({ error: 'Cloudinary could not remove this product image.' }, { status: 502 });
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Unable to remove the previous Cloudinary product image.', error);
    return NextResponse.json({ error: 'Cloudinary could not remove this product image.' }, { status: 502 });
  }
}
