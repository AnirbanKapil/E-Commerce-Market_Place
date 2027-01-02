

import { gql } from 'graphql-tag'
import prisma from '@/lib/prisma'
import { Prisma } from '@/app/generated/prisma/client'

export const orderTypeDefs = gql`
  enum OrderStatus {
    PENDING
    PROCESSING
    SHIPPED
    DELIVERED
    CANCELLED
    REFUND_PENDING
    REFUND_FAILED
    REFUNDED
  }

  enum FulfillmentStatus {
    PENDING
    PROCESSING
    SHIPPED
    DELIVERED
    CANCELLED
  }

  enum SellerSalesRange {
    DAYS_7
    DAYS_30
    DAYS_90
  }

  enum PaymentStatus {
    CREATING
    CREATED
    AUTHORIZED
    CAPTURED
    FAILED
    CANCELLED
    EXPIRED
  }

  enum RefundStatus {
    REQUESTED
    PROCESSING
    COMPLETED
    FAILED
  }

  type OrderRefund {
    status: RefundStatus!
    amount: Decimal!
    requestedAt: String!
    refundedAt: String
  }

  type OrderPayment {
    status: PaymentStatus!
    amount: Decimal!
    currency: String!
    capturedAt: String
    refunds: [OrderRefund!]!
  }

  type SellerSalesSummary {
    grossSales: Decimal!
    orderCount: Int!
    unitsSold: Int!
    averageOrderValue: Decimal!
  }

  type SellerSalesDay {
    date: String!
    grossSales: Decimal!
    orderCount: Int!
  }

  type SellerTopProduct {
    productId: String!
    productName: String!
    unitsSold: Int!
    grossSales: Decimal!
  }

  type SellerSalesOverview {
    summary: SellerSalesSummary!
    dailySales: [SellerSalesDay!]!
    topProducts: [SellerTopProduct!]!
  }

  type CartItem {
    id: String!
    quantity: Int!
    product: Product!
  }

  type OrderItem {
    id: String!
    quantity: Int!
    price: Decimal!
    product: Product!
  }

  type Order {
    id: String!
    totalAmount: Decimal!
    status: OrderStatus!
    createdAt: String!
    updatedAt: String!
    items: [OrderItem!]!
    fulfillments: [OrderFulfillment!]!
    payment: OrderPayment
  }

  type OrderFulfillment {
    id: String!
    orderId: String!
    status: FulfillmentStatus!
    createdAt: String!
    updatedAt: String!
    storeName: String!
    items: [OrderItem!]!
  }

  extend type Query {
    cart: [CartItem!]!
    myOrders: [Order!]!
    myOrder(id: String!): Order
    mySellerFulfillments: [OrderFulfillment!]!
    mySellerSalesOverview(range: SellerSalesRange! = DAYS_30): SellerSalesOverview!
  }

  extend type Mutation {
    addToCart(productId: String!, quantity: Int!): CartItem!
    updateCartItem(cartItemId: String!, quantity: Int!): CartItem!
    removeCartItem(cartItemId: String!): Boolean!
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

type SellerSalesRange = 'DAYS_7' | 'DAYS_30' | 'DAYS_90'

interface SellerSalesSummaryRow {
  grossSales: Prisma.Decimal
  orderCount: number
  unitsSold: number
}

interface SellerSalesDayRow {
  date: string
  grossSales: Prisma.Decimal
  orderCount: number
}

interface SellerTopProductRow {
  productId: string
  productName: string
  unitsSold: number
  grossSales: Prisma.Decimal
}

type PaymentStatusValue =
  | 'CREATING'
  | 'CREATED'
  | 'AUTHORIZED'
  | 'CAPTURED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED'

type RefundStatusValue = 'REQUESTED' | 'PROCESSING' | 'COMPLETED' | 'FAILED'

interface PaymentRefundRecord {
  status: RefundStatusValue
  amountPaise: bigint
  requestedAt: Date
  refundedAt: Date | null
}

interface SuccessfulPaymentRecord {
  status: PaymentStatusValue
  amountPaise: bigint
  currency: string
  capturedAt: Date | null
  refundAttempts?: PaymentRefundRecord[]
}

function paiseToAmount(amountPaise: bigint): Prisma.Decimal {
  return new Prisma.Decimal(amountPaise.toString()).dividedBy(100)
}

const sellerSalesRangeDays: Record<SellerSalesRange, number> = {
  DAYS_7: 7,
  DAYS_30: 30,
  DAYS_90: 90,
}

async function lockCartOwner(transaction: Prisma.TransactionClient, userId: string) {
  const lockedUser = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE
  `
  if (lockedUser.length === 0) throw new Error('User record not found')
}

async function lockCartProduct(transaction: Prisma.TransactionClient, productId: string) {
  const lockedProduct = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR SHARE
  `
  if (lockedProduct.length === 0) throw new Error('This product is not available')
}

function getUtcDayKeys(start: Date, count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(start)
    day.setUTCDate(day.getUTCDate() + index)
    return day.toISOString().slice(0, 10)
  })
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
        include: {
          items: { include: { product: true } },
          fulfillments: {
            orderBy: { createdAt: 'asc' },
            include: {
              store: { select: { name: true } },
              items: { include: { product: true } },
            },
          },
          successfulPayment: {
            include: {
              refundAttempts: { orderBy: { requestedAt: 'desc' } },
            },
          },
        },
        orderBy: { createdAt: 'desc' }
      })
    },
    myOrder: async (
      _parent: unknown,
      { id }: { id: string },
      context: OrderContext,
    ) => {
      if (!context.user?.id) throw new Error("Not authenticated")
      return await context.prisma.order.findFirst({
        where: { id, userId: context.user.id },
        include: {
          items: { include: { product: true } },
          fulfillments: {
            orderBy: { createdAt: 'asc' },
            include: {
              store: { select: { name: true } },
              items: { include: { product: true } },
            },
          },
          successfulPayment: {
            include: {
              refundAttempts: { orderBy: { requestedAt: 'desc' } },
            },
          },
        },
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
        include: {
          store: { select: { name: true } },
          items: { include: { product: true } },
        },
        orderBy: { createdAt: 'desc' },
      })
    },
    mySellerSalesOverview: async (
      _parent: unknown,
      { range = 'DAYS_30' }: { range?: SellerSalesRange },
      context: SellerOrderContext,
    ) => {
      if (!context.user?.id || context.user.role !== 'SELLER') {
        throw new Error('Only sellers can view their sales overview')
      }

      const store = await context.prisma.store.findUnique({
        where: { userId: context.user.id },
        select: { id: true },
      })
      if (!store) throw new Error('Seller store not found')

      const dayCount = sellerSalesRangeDays[range]
      const now = new Date()
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      start.setUTCDate(start.getUTCDate() - dayCount + 1)
      const periodEnd = now.toISOString().slice(0, 23)
      const periodStart = start.toISOString().slice(0, 23)
      const dailySalesDays = getUtcDayKeys(start, dayCount)

      const [summaryRows, dailyRows, topProductRows]: [
        SellerSalesSummaryRow[],
        SellerSalesDayRow[],
        SellerTopProductRow[],
      ] = await Promise.all([
        context.prisma.$queryRaw<SellerSalesSummaryRow[]>`
          SELECT
            COALESCE(SUM(oi."price" * oi."quantity"), 0)::numeric AS "grossSales",
            COUNT(DISTINCT f."id")::integer AS "orderCount",
            COALESCE(SUM(oi."quantity"), 0)::integer AS "unitsSold"
          FROM "OrderFulfillment" f
          INNER JOIN "OrderItem" oi ON oi."fulfillmentId" = f."id"
          WHERE f."storeId" = ${store.id}
            AND f."status" <> 'CANCELLED'::"FulfillmentStatus"
            AND f."createdAt" >= ${periodStart}::timestamp
            AND f."createdAt" < ${periodEnd}::timestamp
        `,
        context.prisma.$queryRaw<SellerSalesDayRow[]>`
          SELECT
            to_char(date_trunc('day', f."createdAt"), 'YYYY-MM-DD') AS "date",
            SUM(oi."price" * oi."quantity")::numeric AS "grossSales",
            COUNT(DISTINCT f."id")::integer AS "orderCount"
          FROM "OrderFulfillment" f
          INNER JOIN "OrderItem" oi ON oi."fulfillmentId" = f."id"
          WHERE f."storeId" = ${store.id}
            AND f."status" <> 'CANCELLED'::"FulfillmentStatus"
            AND f."createdAt" >= ${periodStart}::timestamp
            AND f."createdAt" < ${periodEnd}::timestamp
          GROUP BY date_trunc('day', f."createdAt")
          ORDER BY date_trunc('day', f."createdAt")
        `,
        context.prisma.$queryRaw<SellerTopProductRow[]>`
          SELECT
            p."id" AS "productId",
            p."name" AS "productName",
            SUM(oi."quantity")::integer AS "unitsSold",
            SUM(oi."price" * oi."quantity")::numeric AS "grossSales"
          FROM "OrderFulfillment" f
          INNER JOIN "OrderItem" oi ON oi."fulfillmentId" = f."id"
          INNER JOIN "Product" p ON p."id" = oi."productId"
          WHERE f."storeId" = ${store.id}
            AND f."status" <> 'CANCELLED'::"FulfillmentStatus"
            AND f."createdAt" >= ${periodStart}::timestamp
            AND f."createdAt" < ${periodEnd}::timestamp
          GROUP BY p."id", p."name"
          ORDER BY SUM(oi."quantity") DESC, SUM(oi."price" * oi."quantity") DESC
          LIMIT 5
        `,
      ])

      const summary = summaryRows[0]
      const orderCount = summary?.orderCount ?? 0
      const grossSales = summary?.grossSales ?? new Prisma.Decimal(0)
      const dailySalesByDate = new Map<string, SellerSalesDayRow>(
        dailyRows.map((day): [string, SellerSalesDayRow] => [day.date, day]),
      )

      return {
        summary: {
          grossSales,
          orderCount,
          unitsSold: summary?.unitsSold ?? 0,
          averageOrderValue: orderCount > 0
            ? grossSales.dividedBy(orderCount).toDecimalPlaces(2)
            : new Prisma.Decimal(0),
        },
        dailySales: dailySalesDays.map((date) => {
          const day = dailySalesByDate.get(date)
          return {
            date,
            grossSales: day?.grossSales ?? new Prisma.Decimal(0),
            orderCount: day?.orderCount ?? 0,
          }
        }),
        topProducts: topProductRows,
      }
    },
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

      const user = await prisma.user.findUnique({ where: { email } })
      if (!user) throw new Error("User record not found")

      return prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
        await lockCartOwner(transaction, user.id)
        await lockCartProduct(transaction, productId)

        const product = await transaction.product.findUnique({ where: { id: productId } })
        if (!product || !product.isActive) throw new Error('This product is not available')

        const existingCartItem = await transaction.cartItem.findUnique({
          where: { userId_productId: { userId: user.id, productId } },
        })
        const requestedQuantity = (existingCartItem?.quantity ?? 0) + quantity
        if (product.stock < requestedQuantity) {
          throw new Error(`Only ${product.stock} units are currently available`)
        }

        return transaction.cartItem.upsert({
          where: { userId_productId: { userId: user.id, productId } },
          update: { quantity: { increment: quantity } },
          create: { userId: user.id, productId, quantity },
          include: { product: true },
        })
      })
    },
    updateCartItem: async (
      _parent: unknown,
      { cartItemId, quantity }: { cartItemId: string; quantity: number },
      context: OrderContext,
    ) => {
      const email = context.session?.user?.email
      if (!email) throw new Error("Not authenticated")
      if (!Number.isInteger(quantity) || quantity < 1) {
        throw new Error('Quantity must be a positive integer')
      }

      const user = await prisma.user.findUnique({ where: { email } })
      if (!user) throw new Error('User record not found')

      return prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
        await lockCartOwner(transaction, user.id)
        const cartItem = await transaction.cartItem.findFirst({
          where: { id: cartItemId, userId: user.id },
          select: { id: true, productId: true },
        })
        if (!cartItem) throw new Error('Cart item not found')

        await lockCartProduct(transaction, cartItem.productId)
        const product = await transaction.product.findUnique({
          where: { id: cartItem.productId },
          select: { isActive: true, stock: true },
        })
        if (!product || !product.isActive) {
          throw new Error('This product is no longer available')
        }
        if (quantity > product.stock) {
          throw new Error(`Only ${product.stock} units are currently available`)
        }

        return transaction.cartItem.update({
          where: { id: cartItem.id },
          data: { quantity },
          include: { product: true },
        })
      })
    },
    removeCartItem: async (
      _parent: unknown,
      { cartItemId }: { cartItemId: string },
      context: OrderContext,
    ) => {
      const email = context.session?.user?.email
      if (!email) throw new Error("Not authenticated")

      const user = await prisma.user.findUnique({ where: { email }, select: { id: true } })
      if (!user) throw new Error('User record not found')

      return prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
        await lockCartOwner(transaction, user.id)
        const result = await transaction.cartItem.deleteMany({
          where: { id: cartItemId, userId: user.id },
        })
        if (result.count === 0) throw new Error('Cart item not found')
        return true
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
        include: {
          store: { select: { name: true } },
          items: { include: { product: true } },
        },
      })
    }
  },
  Order: {
    updatedAt: (parent: { updatedAt: Date | string }) =>
      parent.updatedAt instanceof Date ? parent.updatedAt.toISOString() : parent.updatedAt,
    payment: (parent: { successfulPayment?: SuccessfulPaymentRecord | null }) => {
      const payment = parent.successfulPayment
      if (!payment) return null
      return {
        status: payment.status,
        amount: paiseToAmount(payment.amountPaise),
        currency: payment.currency,
        capturedAt: payment.capturedAt ? payment.capturedAt.toISOString() : null,
        refunds: (payment.refundAttempts ?? []).map((refund) => ({
          status: refund.status,
          amount: paiseToAmount(refund.amountPaise),
          requestedAt: refund.requestedAt.toISOString(),
          refundedAt: refund.refundedAt ? refund.refundedAt.toISOString() : null,
        })),
      }
    },
  },
  OrderFulfillment: {
    storeName: (parent: { store?: { name: string } | null }) => parent.store?.name ?? '',
  },
}
