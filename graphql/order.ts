

import { gql } from 'graphql-tag'
import prisma from '@/lib/prisma'
import type { Prisma } from '@/app/generated/prisma/client'

export const orderTypeDefs = gql`
  enum OrderStatus {
    PENDING
    PROCESSING
    SHIPPED
    DELIVERED
    CANCELLED
  }

  enum FulfillmentStatus {
    PENDING
    PROCESSING
    SHIPPED
    DELIVERED
    CANCELLED
  }

  type CartItem {
    id: String!
    quantity: Int!
    product: Product!
  }

  type OrderItem {
    id: String!
    quantity: Int!
    price: Float!
    product: Product!
  }

  type Order {
    id: String!
    totalAmount: Float!
    status: OrderStatus!
    createdAt: String!
    items: [OrderItem!]!
  }

  type OrderFulfillment {
    id: String!
    orderId: String!
    status: FulfillmentStatus!
    createdAt: String!
    updatedAt: String!
    items: [OrderItem!]!
  }

  extend type Query {
    cart: [CartItem!]!
    myOrders: [Order!]!
    mySellerFulfillments: [OrderFulfillment!]!
  }

  extend type Mutation {
    addToCart(productId: String!, quantity: Int!): CartItem!
    checkout: Order!
    updateSellerFulfillmentStatus(id: String!, status: FulfillmentStatus!): OrderFulfillment!
  }
`

interface SellerOrderContext {
  prisma: typeof prisma
  user?: { id: string; role: 'USER' | 'ADMIN' | 'SELLER' }
}

interface OrderContext extends SellerOrderContext {
  session?: { user?: { email?: string | null } }
}

interface CheckoutCartItem {
  id: string
  productId: string
  quantity: number
  product: {
    name: string
    price: number
    stock: number
    isActive: boolean
    storeId: string | null
  }
}

export const orderResolvers = {
  Query: {
    cart: async (_parent: unknown, _args: Record<string, never>, context: OrderContext) => {
      const email = context.session?.user?.email
      if (!email) throw new Error("Not authenticated")
      return await prisma.cartItem.findMany({
        where: { user: { email } },
        include: { product: true }
      })
    },
    myOrders: async (_parent: unknown, _args: Record<string, never>, context: OrderContext) => {
      const email = context.session?.user?.email
      if (!email) throw new Error("Not authenticated")
      return await prisma.order.findMany({
        where: { user: { email } },
        include: { items: { include: { product: true } } },
        orderBy: { createdAt: 'desc' }
      })
    },
    mySellerFulfillments: async (
      _parent: unknown,
      _args: Record<string, never>,
      context: SellerOrderContext,
    ) => {
      if (!context.user?.id || context.user.role !== 'SELLER') {
        throw new Error('Only sellers can view their store orders')
      }

      const store = await context.prisma.store.findUnique({
        where: { userId: context.user.id },
        select: { id: true },
      })
      if (!store) return []

      return context.prisma.orderFulfillment.findMany({
        where: { storeId: store.id },
        include: { items: { include: { product: true } } },
        orderBy: { createdAt: 'desc' },
      })
    }
  },
  Mutation: {
    addToCart: async (
      _parent: unknown,
      { productId, quantity }: { productId: string; quantity: number },
      context: OrderContext,
    ) => {
      const email = context.session?.user?.email
      if (!email) throw new Error("Not authenticated")
      if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Quantity must be a positive integer')

      const product = await prisma.product.findUnique({ where: { id: productId } })
      if (!product || !product.isActive) throw new Error('This product is not available')
      
      const user = await prisma.user.findUnique({ where: { email } })
      if (!user) throw new Error("User record not found")

      const existingCartItem = await prisma.cartItem.findUnique({
        where: { userId_productId: { userId: user.id, productId } },
      })
      const requestedQuantity = (existingCartItem?.quantity ?? 0) + quantity
      if (product.stock < requestedQuantity) {
        throw new Error(`Only ${product.stock} units are currently available`)
      }

      return await prisma.cartItem.upsert({
        where: { userId_productId: { userId: user.id, productId } },
        update: { quantity: { increment: quantity } },
        create: { userId: user.id, productId, quantity },
        include: { product: true }
      })
    },
    checkout: async (
      _parent: unknown,
      _args: Record<string, never>,
      context: OrderContext,
    ) => {
      const email = context.session?.user?.email
      if (!email) throw new Error("Not authenticated")

      const user = await prisma.user.findUnique({
        where: { email },
        include: { cartItems: { include: { product: true } } }
      })

      if (!user || user.cartItems.length === 0) throw new Error("Your shopping cart is empty")

      const cartItems: CheckoutCartItem[] = user.cartItems
      for (const item of cartItems) {
        if (!item.product.isActive) throw new Error(`${item.product.name} is no longer available`)
        if (item.product.stock < item.quantity) {
          throw new Error(`Insufficient inventory for product: ${item.product.name}`)
        }
      }

      
      const totalAmount = cartItems.reduce((sum, item) => sum + (item.product.price * item.quantity), 0)

      return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const newOrder = await tx.order.create({
          data: {
            userId: user.id,
            totalAmount,
            status: 'PENDING'
          }
        })

        const fulfillmentIds = new Map<string, string>()
        for (const item of cartItems) {
          const storeId = item.product.storeId
          if (storeId && !fulfillmentIds.has(storeId)) {
            const fulfillment = await tx.orderFulfillment.create({
              data: {
                orderId: newOrder.id,
                storeId,
              },
              select: { id: true },
            })
            fulfillmentIds.set(storeId, fulfillment.id)
          }
        }

        for (const item of cartItems) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { decrement: item.quantity } }
          })

          await tx.orderItem.create({
            data: {
              orderId: newOrder.id,
              productId: item.productId,
              quantity: item.quantity,
              price: item.product.price,
              fulfillmentId: item.product.storeId
                ? fulfillmentIds.get(item.product.storeId)
                : null,
            }
          })
        }

        await tx.cartItem.deleteMany({ where: { userId: user.id } })

        return await tx.order.findUnique({
          where: { id: newOrder.id },
          include: { items: { include: { product: true } } }
        })
      })
    },
    updateSellerFulfillmentStatus: async (
      _parent: unknown,
      { id, status }: { id: string; status: 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' },
      context: SellerOrderContext,
    ) => {
      if (!context.user?.id || context.user.role !== 'SELLER') {
        throw new Error('Only sellers can update store orders')
      }

      const store = await context.prisma.store.findUnique({
        where: { userId: context.user.id },
        select: { id: true },
      })
      if (!store) throw new Error('Seller store not found')

      const fulfillment = await context.prisma.orderFulfillment.findFirst({
        where: { id, storeId: store.id },
        select: { id: true, status: true },
      })
      if (!fulfillment) throw new Error('Order fulfillment not found in your store')

      const validTransition =
        (fulfillment.status === 'PENDING' && status === 'PROCESSING') ||
        (fulfillment.status === 'PROCESSING' && status === 'SHIPPED')
      if (!validTransition) {
        throw new Error('Orders can only move from Pending to Processing, then Shipped')
      }

      const updated = await context.prisma.orderFulfillment.updateMany({
        where: { id: fulfillment.id, storeId: store.id, status: fulfillment.status },
        data: { status },
      })
      if (updated.count !== 1) {
        throw new Error('Order status changed before your update could be saved. Refresh and try again.')
      }

      return context.prisma.orderFulfillment.findUnique({
        where: { id: fulfillment.id },
        include: { items: { include: { product: true } } },
      })
    }
  }
}
