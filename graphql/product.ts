import { gql } from 'graphql-tag'
import prisma from '@/lib/prisma'
import type { Prisma } from '@/app/generated/prisma/client'

export const productTypeDefs = gql`
  input ProductsFilterInput {
    search: String
    category: String
    storeId: String
    isActive: Boolean
  }

  type Product {
    id: String!
    name: String!
    description: String!
    category: String!
    price: Float!
    imageUrl: String
    stock: Int!
    createdAt: String!
    isActive: Boolean!
    storeId: String
    store: Store
  }

  extend type Query {
    products(input: ProductsFilterInput): [Product!]!
    myStoreProducts(includeInactive: Boolean = false, search: String): [Product!]!
    product(id: String!): Product
  }

  extend type Mutation {
    createProduct(
      name: String!
      description: String!
      category: String!
      price: Float!
      imageUrl: String
      stock: Int!
      storeId: String
      isActive: Boolean = true
    ): Product!
    updateProduct(
      id: String!
      name: String
      description: String
      category: String
      price: Float
      imageUrl: String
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
  description: string
  category: string
  price: number
  stock: number
  imageUrl?: string | null
  storeId?: string | null
  isActive?: boolean | null
}

interface UpdateProductArgs {
  id: string
  name?: string | null
  description?: string | null
  category?: string | null
  price?: number | null
  stock?: number | null
  imageUrl?: string | null
  isActive?: boolean | null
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

export const productResolvers = {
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
      if (!Number.isFinite(args.price) || args.price < 0) {
        throw new Error('Product price must be a non-negative number')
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

      return context.prisma.product.create({
        data: {
          name,
          description,
          category,
          price: args.price,
          imageUrl: args.imageUrl?.trim() || null,
          stock: args.stock,
          isActive: args.isActive ?? true,
          storeId,
        },
      })
    },

    updateProduct: async (_parent: unknown, { id, ...input }: UpdateProductArgs, context: Context) => {
      requireSellerOrAdmin(context)
      const product = await context.prisma.product.findUnique({ where: { id } })
      if (!product) throw new Error('Product not found')

      if (context.user!.role === 'SELLER') {
        const store = await getSellerStore(context)
        if (!store || product.storeId !== store.id) {
          throw new Error('You can only update products in your own store')
        }
      }

      if (input.name != null && !input.name.trim()) {
        throw new Error('Product name cannot be empty')
      }
      if (input.description != null && !input.description.trim()) {
        throw new Error('Product description cannot be empty')
      }
      if (input.category != null && !input.category.trim()) {
        throw new Error('Product category cannot be empty')
      }
      if (input.price != null && (!Number.isFinite(input.price) || input.price < 0)) {
        throw new Error('Product price must be a non-negative number')
      }
      if (input.stock != null && (!Number.isInteger(input.stock) || input.stock < 0)) {
        throw new Error('Product stock must be a non-negative integer')
      }

      const data: Prisma.ProductUpdateInput = {}
      if (input.name != null) data.name = input.name.trim()
      if (input.description != null) data.description = input.description.trim()
      if (input.category != null) data.category = input.category.trim()
      if (input.price != null) data.price = input.price
      if (input.stock != null) data.stock = input.stock
      if (input.isActive != null) data.isActive = input.isActive
      if (Object.prototype.hasOwnProperty.call(input, 'imageUrl')) {
        data.imageUrl = input.imageUrl
      }

      return context.prisma.product.update({ where: { id }, data })
    },
  },

  Product: {
    store: (product: { storeId: string | null }, _args: unknown, context: Context) =>
      product.storeId ? context.prisma.store.findUnique({ where: { id: product.storeId } }) : null,
  },
}
