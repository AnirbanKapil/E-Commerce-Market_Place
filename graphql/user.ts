
import { gql } from 'graphql-tag'
import prisma from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import type { Prisma } from '@/app/generated/prisma/client'

type ResolverContext = {
  session?: { user?: { email?: string | null } }
  user?: { id?: string; role?: 'USER' | 'ADMIN' | 'SELLER' }
  prisma?: typeof prisma
}

type RegisterArgs = {
  email: string
  username: string
  name: string
  password: string
  role?: 'USER' | 'SELLER'
  storeName?: string | null
}

export const userTypeDefs = gql`
  type User {
    id: String!
    email: String
    name: String
    username: String
    role: Role!
    store: Store
  }

  type Store {
    id: String!
    name: String!
    createdAt: String!
    updatedAt: String!
    owner: User!
    products: [Product!]!
  }

  enum SignupRole {
    USER
    SELLER
  }

  extend type Query {
    me: User
    users: [User!]!
    myStore: Store
    store(id: String!): Store
    stores: [Store!]!
  }

  extend type Mutation {
    register(email: String!, username: String!, name: String!, password: String!, role: SignupRole = USER, storeName: String): User!
    updateStore(name: String!): Store!
    becomeSeller(storeName: String!): Store!
  }
`


export const userResolvers = {
  Query: {
    users: async () => await prisma.user.findMany(),
    me: async (_: unknown, __: unknown, context: ResolverContext) => {
      if (!context.session?.user) throw new Error("Not authenticated")
      return await prisma.user.findUnique({ where: { email: context.session.user.email ?? undefined } })
    },
    myStore: async (_: unknown, __: unknown, context: ResolverContext) => {
      if (!context.user?.id) throw new Error('Not authenticated')
      return prisma.store.findUnique({ where: { userId: context.user.id } })
    },
    store: async (_: unknown, { id }: { id: string }) => prisma.store.findUnique({ where: { id } }),
    stores: async () => prisma.store.findMany({ orderBy: { createdAt: 'desc' } }),
  },
  Mutation: {
    register: async (_: unknown, { email, username, name, password, role = 'USER', storeName }: RegisterArgs) => {
      const cleanStoreName = storeName?.trim()
      if (role === 'SELLER' && !cleanStoreName) {
        throw new Error('Store name is required for seller accounts')
      }
      const existingUser = await prisma.user.findFirst({
        where: { OR: [{ email }, { username }] }
      })
      if (existingUser) throw new Error("User already exists")

      const hashedPassword = await bcrypt.hash(password, 12)
      return await prisma.user.create({
        data: {
          email,
          username,
          name,
          password: hashedPassword,
          role,
          ...(role === 'SELLER' && cleanStoreName
            ? { store: { create: { name: cleanStoreName } } }
            : {}),
        },
      })
    },
    updateStore: async (_: unknown, { name }: { name: string }, context: ResolverContext) => {
      if (!context.user?.id || context.user.role !== 'SELLER') {
        throw new Error('Only sellers can update their store')
      }
      const cleanName = name.trim()
      if (!cleanName) throw new Error('Store name cannot be empty')
      return prisma.store.upsert({
        where: { userId: context.user.id },
        create: { name: cleanName, userId: context.user.id },
        update: { name: cleanName },
      })
    },
    becomeSeller: async (
      _parent: unknown,
      { storeName }: { storeName: string },
      context: { user?: { id?: string }; prisma: typeof prisma },
    ) => {
      const userId = context.user?.id
      if (!userId) throw new Error('Not authenticated')

      const cleanName = storeName.trim()
      if (!cleanName) throw new Error('Store name cannot be empty')
      if (cleanName.length > 100) throw new Error('Store name cannot exceed 100 characters')

      return context.prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
        const promotion = await transaction.user.updateMany({
          where: { id: userId, role: 'USER' },
          data: { role: 'SELLER' },
        })
        if (promotion.count !== 1) {
          throw new Error('Only customer accounts can become sellers')
        }

        return transaction.store.create({
          data: { name: cleanName, userId },
        })
      })
    }
  },
  User: {
    store: (user: { id: string }) => prisma.store.findUnique({ where: { userId: user.id } }),
  },
  Store: {
    owner: (store: { userId: string }) => prisma.user.findUnique({ where: { id: store.userId } }),
    products: async (store: { id: string }, _args: unknown, context: ResolverContext) => {
      const isOwner = context.user?.id && context.user.id === (await prisma.store.findUnique({
        where: { id: store.id }, select: { userId: true },
      }))?.userId
      return prisma.product.findMany({
        where: {
          storeId: store.id,
          ...(!isOwner && context.user?.role !== 'ADMIN' ? { isActive: true } : {}),
        },
        orderBy: { createdAt: 'desc' },
      })
    },
  }
}
