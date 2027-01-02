import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import type * as GraphQL from 'graphql';

const require = createRequire(import.meta.url);
const { graphql, print } = require('graphql') as typeof GraphQL;

vi.mock('@/lib/prisma', () => ({ default: {} }));

import { schema } from '@/graphql';
import { GET_MY_ORDER } from '@/app/graphql/operations';

type StoredOrder = ReturnType<typeof makeOrder>;

const product = {
  id: 'product-1',
  name: 'Aero Mug',
  slug: 'aero-mug',
  imageUrl: 'https://example.com/aero-mug.jpg',
  cloudinaryPublicId: null,
  media: [],
};

function makeOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 'order-1',
    userId: 'user-1',
    totalAmount: '250.00',
    status: 'PROCESSING',
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
    updatedAt: new Date('2026-01-02T11:30:00.000Z'),
    items: [
      { id: 'item-1', quantity: 2, price: '125.00', product },
    ],
    fulfillments: [
      {
        id: 'fulfillment-1',
        orderId: 'order-1',
        status: 'PENDING',
        createdAt: new Date('2026-01-01T10:05:00.000Z'),
        updatedAt: new Date('2026-01-01T10:05:00.000Z'),
        store: { name: 'North Store' },
        items: [
          { id: 'item-1', quantity: 2, price: '125.00', product },
        ],
      },
    ],
    successfulPayment: {
      status: 'CAPTURED',
      amountPaise: 25000n,
      currency: 'INR',
      capturedAt: new Date('2026-01-01T10:01:00.000Z'),
      refundAttempts: [],
    },
    ...overrides,
  };
}

function createContext(userId: string | null, orders: StoredOrder[]) {
  const findFirst = vi.fn(async (args: { where: { id?: string; userId?: string } }) => {
    const order = orders.find(
      (candidate) =>
        candidate.id === args.where.id && candidate.userId === args.where.userId,
    );
    return order ?? null;
  });

  return {
    context: {
      prisma: {
        order: {
          findFirst,
          findMany: vi.fn(),
          findUnique: vi.fn(),
        },
        productMedia: {
          findMany: vi.fn(async () => []),
          findFirst: vi.fn(async () => null),
        },
      },
      user: userId ? { id: userId, role: 'USER' as const } : undefined,
      session: userId ? { user: { email: `${userId}@example.com` } } : undefined,
    },
    findFirst,
  };
}

async function executeMyOrder(
  orderId: string,
  context: ReturnType<typeof createContext>['context'],
) {
  return graphql({
    schema,
    source: print(GET_MY_ORDER),
    variableValues: { id: orderId },
    contextValue: context,
  });
}

describe('myOrder resolver', () => {
  it('allows a customer to retrieve their own order using order ID and user ID', async () => {
    const order = makeOrder();
    const { context, findFirst } = createContext('user-1', [order]);

    const result = await executeMyOrder('order-1', context);

    expect(result.errors).toBeUndefined();
    expect(result.data?.myOrder).toMatchObject({
      id: 'order-1',
      totalAmount: '250.00',
      status: 'PROCESSING',
      updatedAt: '2026-01-02T11:30:00.000Z',
      items: [{ id: 'item-1', quantity: 2, price: '125.00' }],
      fulfillments: [
        {
          id: 'fulfillment-1',
          status: 'PENDING',
          storeName: 'North Store',
        },
      ],
      payment: {
        status: 'CAPTURED',
        amount: '250.00',
        currency: 'INR',
        capturedAt: '2026-01-01T10:01:00.000Z',
        refunds: [],
      },
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'order-1', userId: 'user-1' },
      }),
    );
  });

  it('does not allow a customer to retrieve another customer order', async () => {
    const order = makeOrder({ userId: 'user-1' });
    const { context, findFirst } = createContext('user-2', [order]);

    const result = await executeMyOrder('order-1', context);

    expect(result.errors).toBeUndefined();
    expect(result.data?.myOrder).toBeNull();
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'order-1', userId: 'user-2' },
      }),
    );
  });

  it('returns null for a nonexistent order', async () => {
    const { context } = createContext('user-1', [makeOrder()]);

    const result = await executeMyOrder('order-missing', context);

    expect(result.errors).toBeUndefined();
    expect(result.data?.myOrder).toBeNull();
  });

  it('rejects unauthenticated requests', async () => {
    const { context, findFirst } = createContext(null, [makeOrder()]);

    const result = await executeMyOrder('order-1', context);

    expect(result.errors?.[0]?.message).toBe('Not authenticated');
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('returns every seller fulfillment with its store name and items', async () => {
    const order = makeOrder({
      fulfillments: [
        {
          id: 'fulfillment-1',
          orderId: 'order-1',
          status: 'PROCESSING',
          createdAt: new Date('2026-01-01T10:05:00.000Z'),
          updatedAt: new Date('2026-01-01T11:05:00.000Z'),
          store: { name: 'North Store' },
          items: [{ id: 'item-1', quantity: 1, price: '125.00', product }],
        },
        {
          id: 'fulfillment-2',
          orderId: 'order-1',
          status: 'SHIPPED',
          createdAt: new Date('2026-01-01T10:06:00.000Z'),
          updatedAt: new Date('2026-01-02T09:00:00.000Z'),
          store: { name: 'South Store' },
          items: [
            {
              id: 'item-2',
              quantity: 1,
              price: '125.00',
              product: { ...product, id: 'product-2', name: 'Trail Bottle', slug: 'trail-bottle' },
            },
          ],
        },
      ],
    });
    const { context } = createContext('user-1', [order]);

    const result = await executeMyOrder('order-1', context);

    expect(result.errors).toBeUndefined();
    expect(result.data?.myOrder).toMatchObject({
      fulfillments: [
        {
          id: 'fulfillment-1',
          status: 'PROCESSING',
          storeName: 'North Store',
          items: [{ id: 'item-1', quantity: 1, price: '125.00' }],
        },
        {
          id: 'fulfillment-2',
          status: 'SHIPPED',
          storeName: 'South Store',
          items: [
            {
              id: 'item-2',
              quantity: 1,
              price: '125.00',
              product: { name: 'Trail Bottle' },
            },
          ],
        },
      ],
    });
  });

  it('returns a null payment summary when the order has no successful payment', async () => {
    const order = makeOrder({ successfulPayment: null });
    const { context } = createContext('user-1', [order]);

    const result = await executeMyOrder('order-1', context);

    expect(result.errors).toBeUndefined();
    expect(result.data?.myOrder).toMatchObject({ payment: null });
  });

  it('returns payment refund attempts with status, amount and timestamps', async () => {
    const order = makeOrder({
      successfulPayment: {
        status: 'CAPTURED',
        amountPaise: 25000n,
        currency: 'INR',
        capturedAt: new Date('2026-01-01T10:01:00.000Z'),
        refundAttempts: [
          {
            status: 'COMPLETED',
            amountPaise: 10000n,
            requestedAt: new Date('2026-01-03T08:00:00.000Z'),
            refundedAt: new Date('2026-01-03T08:05:00.000Z'),
          },
          {
            status: 'FAILED',
            amountPaise: 5000n,
            requestedAt: new Date('2026-01-04T09:00:00.000Z'),
            refundedAt: null,
          },
        ],
      },
    });
    const { context } = createContext('user-1', [order]);

    const result = await executeMyOrder('order-1', context);

    expect(result.errors).toBeUndefined();
    expect(result.data?.myOrder).toMatchObject({
      payment: {
        status: 'CAPTURED',
        amount: '250.00',
        currency: 'INR',
        capturedAt: '2026-01-01T10:01:00.000Z',
        refunds: [
          {
            status: 'COMPLETED',
            amount: '100.00',
            requestedAt: '2026-01-03T08:00:00.000Z',
            refundedAt: '2026-01-03T08:05:00.000Z',
          },
          {
            status: 'FAILED',
            amount: '50.00',
            requestedAt: '2026-01-04T09:00:00.000Z',
            refundedAt: null,
          },
        ],
      },
    });
  });
});
