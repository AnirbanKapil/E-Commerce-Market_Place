import { gql } from 'graphql-tag'
import prisma from '@/lib/prisma'
import type { Prisma } from '@/app/generated/prisma/client'
import { getCloudinaryClient, isCloudinaryProductPublicId } from '@/lib/cloudinary'
import { decimalScalar } from './decimalScalar'
import { slugifyProductName } from '@/lib/productSlug'

export const productTypeDefs = gql`
  scalar Decimal

  input ProductsFilterInput {
    search: String
    category: String
    storeId: String
    isActive: Boolean
  }

  enum ProductMediaType {
    IMAGE
    MODEL_3D
  }

  type ProductMedia {
    id: String!
    mediaType: ProductMediaType!
    url: String!
    sortOrder: Int!
    cloudinaryPublicId: String
  }

  input ProductImageInput {
    url: String!
    cloudinaryPublicId: String
  }

  type Product {
    id: String!
    name: String!
    slug: String!
    brand: String
    description: String!
    category: String!
    price: Decimal!
    originalPrice: Decimal
    rating: Float
    reviewCount: Int!
    imageUrl: String
    stock: Int!
    createdAt: String!
    updatedAt: String!
    isActive: Boolean!
    storeId: String
    store: Store
    media: [ProductMedia!]!
    cloudinaryPublicId: String
  }

  extend type Query {
    products(input: ProductsFilterInput): [Product!]!
    myStoreProducts(includeInactive: Boolean = false, search: String): [Product!]!
    product(id: String!): Product
  }

  extend type Mutation {
    createProduct(
      name: String!
      slug: String
      brand: String
      description: String!
      category: String!
      price: Decimal!
      originalPrice: Decimal
      rating: Float
      reviewCount: Int
      imageUrl: String
      cloudinaryPublicId: String
      images: [ProductImageInput!]
      stock: Int!
      storeId: String
      isActive: Boolean = true
    ): Product!
    updateProduct(
      id: String!
      name: String
      slug: String
      brand: String
      description: String
      category: String
      price: Decimal
      originalPrice: Decimal
      rating: Float
      reviewCount: Int
      imageUrl: String
      cloudinaryPublicId: String
      images: [ProductImageInput!]
      stock: Int
      isActive: Boolean
    ): Product!
  }
`

interface Context {
  prisma: typeof prisma
  user?: { id: string; role: 'USER' | 'ADMIN' | 'SELLER' }
}

interface ProductsArgs {
  input?: {
    search?: string
    category?: string
    storeId?: string
    isActive?: boolean | null
  }
}

interface CreateProductArgs {
  name: string
  slug?: string | null
  brand?: string | null
  description: string
  category: string
  price: Prisma.Decimal
  originalPrice?: Prisma.Decimal | null
  rating?: number | null
  reviewCount?: number | null
  stock: number
  imageUrl?: string | null
  cloudinaryPublicId?: string | null
  images?: ProductImageInput[] | null
  storeId?: string | null
  isActive?: boolean | null
}

interface UpdateProductArgs {
  id: string
  name?: string | null
  slug?: string | null
  brand?: string | null
  description?: string | null
  category?: string | null
  price?: Prisma.Decimal | null
  originalPrice?: Prisma.Decimal | null
  rating?: number | null
  reviewCount?: number | null
  stock?: number | null
  imageUrl?: string | null
  cloudinaryPublicId?: string | null
  images?: ProductImageInput[] | null
  isActive?: boolean | null
}

interface ProductImageInput {
  url: string
  cloudinaryPublicId?: string | null
}

interface NormalizedProductImage {
  url: string
  publicId: string | null
  provider: 'CLOUDINARY' | 'EXTERNAL'
}

const MAX_PRODUCT_IMAGES = 5

function isSlugUniqueConflict(error: unknown): boolean {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    error.code !== 'P2002' ||
    !('meta' in error) ||
    typeof error.meta !== 'object' ||
    error.meta === null ||
    !('target' in error.meta)
  ) return false
  return String(error.meta.target).toLowerCase().includes('slug')
}

async function findAvailableSlug(
  client: Context['prisma'],
  baseSlug: string,
  exceptId?: string,
): Promise<string> {
  let suffix = 1
  while (true) {
    const candidate = suffix === 1 ? baseSlug : `${baseSlug}-${suffix}`
    const existing = await client.product.findUnique({
      where: { slug: candidate },
      select: { id: true },
    })
    if (!existing || existing.id === exceptId) return candidate
    suffix += 1
  }
}

const requireSellerOrAdmin = (context: Context) => {
  if (!context.user || !['SELLER', 'ADMIN'].includes(context.user.role)) {
    throw new Error('Not authorized to manage products')
  }
}

async function getSellerStore(context: Context) {
  if (!context.user) throw new Error('Not authenticated')
  return context.prisma.store.findUnique({ where: { userId: context.user.id } })
}

function validateCloudinaryImage(
  imageUrl: string | null | undefined,
  publicId: string | null | undefined,
  storeId: string | null,
): boolean {
  if (!publicId) return false
  if (!storeId || !imageUrl || !isCloudinaryProductPublicId(publicId, storeId)) {
    throw new Error('The uploaded image is not associated with your store')
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME
  if (!cloudName) throw new Error('Cloudinary is not configured on the server')
  let url: URL
  try {
    url = new URL(imageUrl)
  } catch {
    throw new Error('The uploaded image URL is invalid')
  }

  let decodedPath: string
  try {
    decodedPath = decodeURIComponent(url.pathname)
  } catch {
    throw new Error('The uploaded image URL is invalid')
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'res.cloudinary.com' ||
    !decodedPath.includes(`/${cloudName}/image/upload/`) ||
    !decodedPath.includes(publicId)
  ) {
    throw new Error('The uploaded image URL does not match the signed Cloudinary asset')
  }

  return true
}

function normalizeProductImages(
  images: ProductImageInput[],
  storeId: string | null,
): NormalizedProductImage[] {
  if (images.length > MAX_PRODUCT_IMAGES) {
    throw new Error(`A product can have at most ${MAX_PRODUCT_IMAGES} images`)
  }

  return images.map(({ url, cloudinaryPublicId }) => {
    const normalizedUrl = url.trim()
    if (!normalizedUrl) throw new Error('Product image URL cannot be empty')
    const publicId = cloudinaryPublicId?.trim() || null
    const isCloudinaryImage = validateCloudinaryImage(normalizedUrl, publicId, storeId)
    return {
      url: normalizedUrl,
      publicId: isCloudinaryImage ? publicId : null,
      provider: isCloudinaryImage ? 'CLOUDINARY' : 'EXTERNAL',
    }
  })
}

export const productResolvers = {
  Decimal: decimalScalar,
  Query: {
    products: async (_parent: unknown, args: ProductsArgs, context: Context) => {
      const input = args.input ?? {}
      const isAdmin = context.user?.role === 'ADMIN'
      if (input.isActive === false && !isAdmin) {
        throw new Error('Only administrators can query inactive products')
      }

      const where: Prisma.ProductWhereInput = {}
      const searchKeyword = input.search?.trim()

      if (!isAdmin) where.isActive = true
      if (input.isActive != null) where.isActive = input.isActive
      if (input.category) where.category = input.category
      if (input.storeId) where.storeId = input.storeId
      if (searchKeyword) {
        where.OR = [
          { name: { contains: searchKeyword, mode: 'insensitive' } },
          { description: { contains: searchKeyword, mode: 'insensitive' } },
        ]
      }

      return context.prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      })
    },

    myStoreProducts: async (
      _parent: unknown,
      args: { includeInactive?: boolean; search?: string },
      context: Context,
    ) => {
      if (context.user?.role !== 'SELLER') {
        throw new Error('Only sellers can view their store products')
      }

      const store = await getSellerStore(context)
      if (!store) return []

      const where: Prisma.ProductWhereInput = { storeId: store.id }
      if (!args.includeInactive) where.isActive = true
      const searchKeyword = args.search?.trim()
      if (searchKeyword) {
        where.OR = [
          { name: { contains: searchKeyword, mode: 'insensitive' } },
          { description: { contains: searchKeyword, mode: 'insensitive' } },
        ]
      }

      return context.prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      })
    },

    product: async (_parent: unknown, { id }: { id: string }, context: Context) => {
      const product = await context.prisma.product.findUnique({ where: { id } })
        ?? await context.prisma.product.findUnique({ where: { slug: id } })
      if (!product || (!product.isActive && context.user?.role !== 'ADMIN')) return null
      return product
    },
  },

  Mutation: {
    createProduct: async (_parent: unknown, args: CreateProductArgs, context: Context) => {
      requireSellerOrAdmin(context)
      const name = args.name.trim()
      const description = args.description.trim()
      const category = args.category.trim()
      if (!name) throw new Error('Product name cannot be empty')
      if (!description) throw new Error('Product description cannot be empty')
      if (!category) throw new Error('Product category cannot be empty')
      if (!args.price.isFinite() || args.price.isNegative()) {
        throw new Error('Product price must be a non-negative number')
      }
      if (args.originalPrice?.isNegative()) {
        throw new Error('Original price must be a non-negative number')
      }
      if (args.rating != null && (!Number.isFinite(args.rating) || args.rating < 0 || args.rating > 5)) {
        throw new Error('Product rating must be between 0 and 5')
      }
      if (args.reviewCount != null && (!Number.isInteger(args.reviewCount) || args.reviewCount < 0)) {
        throw new Error('Review count must be a non-negative integer')
      }
      if (!Number.isInteger(args.stock) || args.stock < 0) {
        throw new Error('Product stock must be a non-negative integer')
      }

      let storeId: string | null = null
      if (context.user!.role === 'SELLER') {
        const store = await getSellerStore(context)
        if (!store) throw new Error('Create a store before adding products')
        storeId = store.id
      } else if (args.storeId) {
        const store = await context.prisma.store.findUnique({ where: { id: args.storeId } })
        if (!store) throw new Error('Store not found')
        storeId = store.id
      }

      const imageUrl = args.imageUrl?.trim() || null
      const publicId = args.cloudinaryPublicId?.trim() || null
      const images = args.images
        ? normalizeProductImages(args.images, storeId)
        : imageUrl
          ? normalizeProductImages([{ url: imageUrl, cloudinaryPublicId: publicId }], storeId)
          : (validateCloudinaryImage(imageUrl, publicId, storeId), [])
      const primaryImageUrl = images[0]?.url ?? null

      const baseSlug = slugifyProductName(args.slug?.trim() || name)
      while (true) {
        const slug = await findAvailableSlug(context.prisma, baseSlug)
        try {
          return await context.prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
            const product = await transaction.product.create({
              data: {
                name,
                slug,
                brand: args.brand?.trim() || null,
                description,
                category,
                price: args.price,
                originalPrice: args.originalPrice ?? null,
                rating: args.rating ?? null,
                reviewCount: args.reviewCount ?? 0,
                imageUrl: primaryImageUrl,
                stock: args.stock,
                isActive: args.isActive ?? true,
                storeId,
              },
            })

            if (images.length) {
              await transaction.productMedia.createMany({
                data: images.map((image, sortOrder) => ({
                  productId: product.id,
                  mediaType: 'IMAGE',
                  provider: image.provider,
                  url: image.url,
                  publicId: image.publicId,
                  sortOrder,
                })),
              })
            }

            return product
          })
        } catch (error) {
          if (!isSlugUniqueConflict(error)) throw error
        }
      }
    },

    updateProduct: async (_parent: unknown, { id, ...input }: UpdateProductArgs, context: Context) => {
      requireSellerOrAdmin(context)
      const product = await context.prisma.product.findUnique({ where: { id } })
      if (!product) throw new Error('Product not found')
      const previousImages = await context.prisma.productMedia.findMany({
        where: { productId: id, mediaType: 'IMAGE' },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      })
      const previousImage = previousImages[0]

      if (context.user!.role === 'SELLER') {
        const store = await getSellerStore(context)
        if (!store || product.storeId !== store.id) {
          throw new Error('You can only update products in your own store')
        }
      }

      if (input.name != null && !input.name.trim()) {
        throw new Error('Product name cannot be empty')
      }
      if (input.slug != null && !input.slug.trim()) {
        throw new Error('Product slug cannot be empty')
      }
      if (input.rating != null && (!Number.isFinite(input.rating) || input.rating < 0 || input.rating > 5)) {
        throw new Error('Product rating must be between 0 and 5')
      }
      if (input.reviewCount != null && (!Number.isInteger(input.reviewCount) || input.reviewCount < 0)) {
        throw new Error('Review count must be a non-negative integer')
      }
      if (input.description != null && !input.description.trim()) {
        throw new Error('Product description cannot be empty')
      }
      if (input.category != null && !input.category.trim()) {
        throw new Error('Product category cannot be empty')
      }
      if (input.price != null && (!input.price.isFinite() || input.price.isNegative())) {
        throw new Error('Product price must be a non-negative number')
      }
      if (input.originalPrice != null && (!input.originalPrice.isFinite() || input.originalPrice.isNegative())) {
        throw new Error('Original price must be a non-negative number')
      }
      if (input.stock != null && (!Number.isInteger(input.stock) || input.stock < 0)) {
        throw new Error('Product stock must be a non-negative integer')
      }

      const data: Prisma.ProductUpdateInput = {}
      if (input.name != null) data.name = input.name.trim()
      if (input.slug != null && input.slug.trim() !== product.slug) {
        data.slug = await findAvailableSlug(
          context.prisma,
          slugifyProductName(input.slug.trim()),
          id,
        )
      }
      if (input.brand != null) data.brand = input.brand.trim() || null
      if (input.description != null) data.description = input.description.trim()
      if (input.category != null) data.category = input.category.trim()
      if (input.price != null) data.price = input.price
      if (input.originalPrice !== undefined) data.originalPrice = input.originalPrice
      if (input.rating !== undefined) data.rating = input.rating
      if (input.reviewCount != null) data.reviewCount = input.reviewCount
      if (input.stock != null) data.stock = input.stock
      if (input.isActive != null) data.isActive = input.isActive
      const imageUrlProvided = Object.prototype.hasOwnProperty.call(input, 'imageUrl')
      const cloudinaryPublicIdProvided = Object.prototype.hasOwnProperty.call(input, 'cloudinaryPublicId')
      const imageFieldsProvided = imageUrlProvided || cloudinaryPublicIdProvided
      const imagesProvided = Object.prototype.hasOwnProperty.call(input, 'images')
      const nextImages = imagesProvided
        ? normalizeProductImages(input.images ?? [], product.storeId)
        : null
      const nextImageUrl = imageUrlProvided
        ? input.imageUrl?.trim() || null
        : product.imageUrl
      const nextPublicId = cloudinaryPublicIdProvided
        ? input.cloudinaryPublicId?.trim() || null
        : imageUrlProvided && nextImageUrl !== product.imageUrl
          ? null
          : previousImage?.publicId ?? null
      const imageChanged = imagesProvided || (imageFieldsProvided && (
        nextImageUrl !== product.imageUrl ||
        nextPublicId !== (previousImage?.publicId ?? null)
      ))
      const isCloudinaryImage = !imagesProvided && imageChanged
        ? validateCloudinaryImage(nextImageUrl, nextPublicId, product.storeId)
        : false
      if (imageChanged) data.imageUrl = imagesProvided
        ? nextImages?.[0]?.url ?? null
        : nextImageUrl

      const updatedProduct = await context.prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
        const updated = await transaction.product.update({ where: { id }, data })
        if (imageChanged) {
          await transaction.productMedia.deleteMany({
            where: { productId: id, mediaType: 'IMAGE' },
          })
          if (nextImages?.length) {
            await transaction.productMedia.createMany({
              data: nextImages.map((image, sortOrder) => ({
                productId: id,
                mediaType: 'IMAGE',
                provider: image.provider,
                url: image.url,
                publicId: image.publicId,
                sortOrder,
              })),
            })
          } else if (nextImageUrl && !imagesProvided) {
            await transaction.productMedia.create({
              data: {
                productId: id,
                mediaType: 'IMAGE',
                provider: isCloudinaryImage ? 'CLOUDINARY' : 'EXTERNAL',
                url: nextImageUrl,
                publicId: isCloudinaryImage ? nextPublicId : null,
              },
            })
          }
        }
        return updated
      })

      if (imageChanged) {
        const nextPublicIds = new Set(
          imagesProvided
            ? nextImages?.map((image) => image.publicId).filter((value): value is string => Boolean(value))
            : nextPublicId ? [nextPublicId] : [],
        )
        for (const previous of previousImages) {
          if (
            previous.provider !== 'CLOUDINARY' ||
            !previous.publicId ||
            nextPublicIds.has(previous.publicId)
          ) continue

          try {
            const result = await getCloudinaryClient().uploader.destroy(previous.publicId, {
              resource_type: 'image',
              type: 'upload',
              invalidate: true,
            })
            if (result.result !== 'ok' && result.result !== 'not found') {
              console.error('Cloudinary returned an unsuccessful replaced-image cleanup result.', result)
            }
          } catch (error) {
            console.error('Product was updated, but a previous Cloudinary image could not be removed.', error)
          }
        }
      }

      return updatedProduct
    },
  },

  Product: {
    store: (product: { storeId: string | null }, _args: unknown, context: Context) =>
      product.storeId ? context.prisma.store.findUnique({ where: { id: product.storeId } }) : null,
    media: (product: { id: string }, _args: unknown, context: Context) =>
      context.prisma.productMedia.findMany({
        where: { productId: product.id },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, mediaType: true, url: true, sortOrder: true, productId: true, publicId: true },
      }),
    cloudinaryPublicId: async (
      product: { id: string; storeId: string | null },
      _args: unknown,
      context: Context,
    ) => {
      if (context.user?.role !== 'ADMIN') {
        if (context.user?.role !== 'SELLER' || !product.storeId) return null
        const store = await getSellerStore(context)
        if (store?.id !== product.storeId) return null
      }

      const image = await context.prisma.productMedia.findFirst({
        where: { productId: product.id, mediaType: 'IMAGE', provider: 'CLOUDINARY' },
        select: { publicId: true },
      })
      return image?.publicId ?? null
    },
  },

  ProductMedia: {
    cloudinaryPublicId: async (
      media: { productId: string; publicId: string | null },
      _args: unknown,
      context: Context,
    ) => {
      if (!media.publicId) return null
      if (context.user?.role === 'ADMIN') return media.publicId
      if (context.user?.role !== 'SELLER') return null

      const product = await context.prisma.product.findUnique({
        where: { id: media.productId },
        select: { storeId: true },
      })
      if (!product?.storeId) return null
      const store = await getSellerStore(context)
      return store?.id === product.storeId ? media.publicId : null
    },
  },
}
