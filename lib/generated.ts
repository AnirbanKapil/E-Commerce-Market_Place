import { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
import { useMutation, useQuery, UseMutationOptions, UseQueryOptions } from '@tanstack/react-query';
import { useCustomFetcher } from './fetcher';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = { [_ in K]?: never };
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  Decimal: { input: string; output: string; }
};

export type CartItem = {
  __typename?: 'CartItem';
  id: Scalars['String']['output'];
  product: Product;
  quantity: Scalars['Int']['output'];
};

export enum FulfillmentStatus {
  Cancelled = 'CANCELLED',
  Delivered = 'DELIVERED',
  Pending = 'PENDING',
  Processing = 'PROCESSING',
  Shipped = 'SHIPPED'
}

export type Mutation = {
  __typename?: 'Mutation';
  _empty?: Maybe<Scalars['String']['output']>;
  addToCart: CartItem;
  becomeSeller: Store;
  createProduct: Product;
  register: User;
  removeCartItem: Scalars['Boolean']['output'];
  updateCartItem: CartItem;
  updateProduct: Product;
  updateSellerFulfillmentStatus: OrderFulfillment;
  updateStore: Store;
};


export type MutationAddToCartArgs = {
  productId: Scalars['String']['input'];
  quantity: Scalars['Int']['input'];
};


export type MutationBecomeSellerArgs = {
  storeName: Scalars['String']['input'];
};


export type MutationCreateProductArgs = {
  brand?: InputMaybe<Scalars['String']['input']>;
  category: Scalars['String']['input'];
  cloudinaryPublicId?: InputMaybe<Scalars['String']['input']>;
  description: Scalars['String']['input'];
  imageUrl?: InputMaybe<Scalars['String']['input']>;
  images?: InputMaybe<Array<ProductImageInput>>;
  isActive?: InputMaybe<Scalars['Boolean']['input']>;
  name: Scalars['String']['input'];
  originalPrice?: InputMaybe<Scalars['Decimal']['input']>;
  price: Scalars['Decimal']['input'];
  rating?: InputMaybe<Scalars['Float']['input']>;
  reviewCount?: InputMaybe<Scalars['Int']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
  stock: Scalars['Int']['input'];
  storeId?: InputMaybe<Scalars['String']['input']>;
};


export type MutationRegisterArgs = {
  email: Scalars['String']['input'];
  name: Scalars['String']['input'];
  password: Scalars['String']['input'];
  role?: InputMaybe<SignupRole>;
  storeName?: InputMaybe<Scalars['String']['input']>;
  username: Scalars['String']['input'];
};


export type MutationRemoveCartItemArgs = {
  cartItemId: Scalars['String']['input'];
};


export type MutationUpdateCartItemArgs = {
  cartItemId: Scalars['String']['input'];
  quantity: Scalars['Int']['input'];
};


export type MutationUpdateProductArgs = {
  brand?: InputMaybe<Scalars['String']['input']>;
  category?: InputMaybe<Scalars['String']['input']>;
  cloudinaryPublicId?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  id: Scalars['String']['input'];
  imageUrl?: InputMaybe<Scalars['String']['input']>;
  images?: InputMaybe<Array<ProductImageInput>>;
  isActive?: InputMaybe<Scalars['Boolean']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  originalPrice?: InputMaybe<Scalars['Decimal']['input']>;
  price?: InputMaybe<Scalars['Decimal']['input']>;
  rating?: InputMaybe<Scalars['Float']['input']>;
  reviewCount?: InputMaybe<Scalars['Int']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
  stock?: InputMaybe<Scalars['Int']['input']>;
};


export type MutationUpdateSellerFulfillmentStatusArgs = {
  id: Scalars['String']['input'];
  status: FulfillmentStatus;
};


export type MutationUpdateStoreArgs = {
  name: Scalars['String']['input'];
};

export type Order = {
  __typename?: 'Order';
  createdAt: Scalars['String']['output'];
  fulfillments: Array<OrderFulfillment>;
  id: Scalars['String']['output'];
  items: Array<OrderItem>;
  payment?: Maybe<OrderPayment>;
  status: OrderStatus;
  totalAmount: Scalars['Decimal']['output'];
  updatedAt: Scalars['String']['output'];
};

export type OrderFulfillment = {
  __typename?: 'OrderFulfillment';
  createdAt: Scalars['String']['output'];
  id: Scalars['String']['output'];
  items: Array<OrderItem>;
  orderId: Scalars['String']['output'];
  status: FulfillmentStatus;
  storeName: Scalars['String']['output'];
  updatedAt: Scalars['String']['output'];
};

export type OrderItem = {
  __typename?: 'OrderItem';
  id: Scalars['String']['output'];
  price: Scalars['Decimal']['output'];
  product: Product;
  quantity: Scalars['Int']['output'];
};

export type OrderPayment = {
  __typename?: 'OrderPayment';
  amount: Scalars['Decimal']['output'];
  capturedAt?: Maybe<Scalars['String']['output']>;
  currency: Scalars['String']['output'];
  refunds: Array<OrderRefund>;
  status: PaymentStatus;
};

export type OrderRefund = {
  __typename?: 'OrderRefund';
  amount: Scalars['Decimal']['output'];
  refundedAt?: Maybe<Scalars['String']['output']>;
  requestedAt: Scalars['String']['output'];
  status: RefundStatus;
};

export enum OrderStatus {
  Cancelled = 'CANCELLED',
  Delivered = 'DELIVERED',
  Pending = 'PENDING',
  Processing = 'PROCESSING',
  Refunded = 'REFUNDED',
  RefundFailed = 'REFUND_FAILED',
  RefundPending = 'REFUND_PENDING',
  Shipped = 'SHIPPED'
}

export enum PaymentStatus {
  Authorized = 'AUTHORIZED',
  Cancelled = 'CANCELLED',
  Captured = 'CAPTURED',
  Created = 'CREATED',
  Creating = 'CREATING',
  Expired = 'EXPIRED',
  Failed = 'FAILED'
}

export type Product = {
  __typename?: 'Product';
  brand?: Maybe<Scalars['String']['output']>;
  category: Scalars['String']['output'];
  cloudinaryPublicId?: Maybe<Scalars['String']['output']>;
  createdAt: Scalars['String']['output'];
  description: Scalars['String']['output'];
  id: Scalars['String']['output'];
  imageUrl?: Maybe<Scalars['String']['output']>;
  isActive: Scalars['Boolean']['output'];
  media: Array<ProductMedia>;
  name: Scalars['String']['output'];
  originalPrice?: Maybe<Scalars['Decimal']['output']>;
  price: Scalars['Decimal']['output'];
  rating?: Maybe<Scalars['Float']['output']>;
  reviewCount: Scalars['Int']['output'];
  slug: Scalars['String']['output'];
  stock: Scalars['Int']['output'];
  store?: Maybe<Store>;
  storeId?: Maybe<Scalars['String']['output']>;
  updatedAt: Scalars['String']['output'];
};

export type ProductImageInput = {
  cloudinaryPublicId?: InputMaybe<Scalars['String']['input']>;
  url: Scalars['String']['input'];
};

export type ProductMedia = {
  __typename?: 'ProductMedia';
  cloudinaryPublicId?: Maybe<Scalars['String']['output']>;
  id: Scalars['String']['output'];
  mediaType: ProductMediaType;
  sortOrder: Scalars['Int']['output'];
  url: Scalars['String']['output'];
};

export enum ProductMediaType {
  Image = 'IMAGE',
  Model_3D = 'MODEL_3D'
}

export type ProductsFilterInput = {
  category?: InputMaybe<Scalars['String']['input']>;
  isActive?: InputMaybe<Scalars['Boolean']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
  storeId?: InputMaybe<Scalars['String']['input']>;
};

export type Query = {
  __typename?: 'Query';
  _empty?: Maybe<Scalars['String']['output']>;
  cart: Array<CartItem>;
  me?: Maybe<User>;
  myOrder?: Maybe<Order>;
  myOrders: Array<Order>;
  mySellerFulfillments: Array<OrderFulfillment>;
  mySellerSalesOverview: SellerSalesOverview;
  myStore?: Maybe<Store>;
  myStoreProducts: Array<Product>;
  product?: Maybe<Product>;
  products: Array<Product>;
  store?: Maybe<Store>;
  stores: Array<Store>;
  users: Array<User>;
};


export type QueryMyOrderArgs = {
  id: Scalars['String']['input'];
};


export type QueryMySellerSalesOverviewArgs = {
  range?: SellerSalesRange;
};


export type QueryMyStoreProductsArgs = {
  includeInactive?: InputMaybe<Scalars['Boolean']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryProductArgs = {
  id: Scalars['String']['input'];
};


export type QueryProductsArgs = {
  input?: InputMaybe<ProductsFilterInput>;
};


export type QueryStoreArgs = {
  id: Scalars['String']['input'];
};

export enum RefundStatus {
  Completed = 'COMPLETED',
  Failed = 'FAILED',
  Processing = 'PROCESSING',
  Requested = 'REQUESTED'
}

export enum Role {
  Admin = 'ADMIN',
  Seller = 'SELLER',
  User = 'USER'
}

export type SellerSalesDay = {
  __typename?: 'SellerSalesDay';
  date: Scalars['String']['output'];
  grossSales: Scalars['Decimal']['output'];
  orderCount: Scalars['Int']['output'];
};

export type SellerSalesOverview = {
  __typename?: 'SellerSalesOverview';
  dailySales: Array<SellerSalesDay>;
  summary: SellerSalesSummary;
  topProducts: Array<SellerTopProduct>;
};

export enum SellerSalesRange {
  Days_7 = 'DAYS_7',
  Days_30 = 'DAYS_30',
  Days_90 = 'DAYS_90'
}

export type SellerSalesSummary = {
  __typename?: 'SellerSalesSummary';
  averageOrderValue: Scalars['Decimal']['output'];
  grossSales: Scalars['Decimal']['output'];
  orderCount: Scalars['Int']['output'];
  unitsSold: Scalars['Int']['output'];
};

export type SellerTopProduct = {
  __typename?: 'SellerTopProduct';
  grossSales: Scalars['Decimal']['output'];
  productId: Scalars['String']['output'];
  productName: Scalars['String']['output'];
  unitsSold: Scalars['Int']['output'];
};

export enum SignupRole {
  Seller = 'SELLER',
  User = 'USER'
}

export type Store = {
  __typename?: 'Store';
  createdAt: Scalars['String']['output'];
  id: Scalars['String']['output'];
  name: Scalars['String']['output'];
  owner: User;
  products: Array<Product>;
  updatedAt: Scalars['String']['output'];
};

export type User = {
  __typename?: 'User';
  email?: Maybe<Scalars['String']['output']>;
  id: Scalars['String']['output'];
  name?: Maybe<Scalars['String']['output']>;
  role: Role;
  store?: Maybe<Store>;
  username?: Maybe<Scalars['String']['output']>;
};

export type CreateProductMutationVariables = Exact<{
  name: Scalars['String']['input'];
  slug?: InputMaybe<Scalars['String']['input']>;
  brand?: InputMaybe<Scalars['String']['input']>;
  description: Scalars['String']['input'];
  category: Scalars['String']['input'];
  price: Scalars['Decimal']['input'];
  originalPrice?: InputMaybe<Scalars['Decimal']['input']>;
  rating?: InputMaybe<Scalars['Float']['input']>;
  reviewCount?: InputMaybe<Scalars['Int']['input']>;
  stock: Scalars['Int']['input'];
  imageUrl?: InputMaybe<Scalars['String']['input']>;
  cloudinaryPublicId?: InputMaybe<Scalars['String']['input']>;
  images?: InputMaybe<Array<ProductImageInput> | ProductImageInput>;
  storeId?: InputMaybe<Scalars['String']['input']>;
  isActive?: InputMaybe<Scalars['Boolean']['input']>;
}>;


export type CreateProductMutation = { __typename?: 'Mutation', createProduct: { __typename?: 'Product', id: string, name: string, slug: string, brand?: string | null, category: string, price: string, originalPrice?: string | null, rating?: number | null, reviewCount: number, stock: number, isActive: boolean, storeId?: string | null } };

export type GetMeQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMeQuery = { __typename?: 'Query', me?: { __typename?: 'User', id: string, email?: string | null, name?: string | null, username?: string | null, role: Role, store?: { __typename?: 'Store', id: string, name: string } | null } | null };

export type GetMyOrdersQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyOrdersQuery = { __typename?: 'Query', myOrders: Array<{ __typename?: 'Order', id: string, totalAmount: string, status: OrderStatus, createdAt: string, items: Array<{ __typename?: 'OrderItem', id: string, quantity: number, price: string, product: { __typename?: 'Product', id: string, name: string, slug: string, imageUrl?: string | null, cloudinaryPublicId?: string | null, media: Array<{ __typename?: 'ProductMedia', id: string, mediaType: ProductMediaType, url: string, sortOrder: number, cloudinaryPublicId?: string | null }> } }> }> };

export type GetMyOrderQueryVariables = Exact<{
  id: Scalars['String']['input'];
}>;


export type GetMyOrderQuery = { __typename?: 'Query', myOrder?: { __typename?: 'Order', id: string, totalAmount: string, status: OrderStatus, createdAt: string, updatedAt: string, items: Array<{ __typename?: 'OrderItem', id: string, quantity: number, price: string, product: { __typename?: 'Product', id: string, name: string, slug: string, imageUrl?: string | null, cloudinaryPublicId?: string | null, media: Array<{ __typename?: 'ProductMedia', id: string, mediaType: ProductMediaType, url: string, sortOrder: number, cloudinaryPublicId?: string | null }> } }>, fulfillments: Array<{ __typename?: 'OrderFulfillment', id: string, status: FulfillmentStatus, createdAt: string, updatedAt: string, storeName: string, items: Array<{ __typename?: 'OrderItem', id: string, quantity: number, price: string, product: { __typename?: 'Product', id: string, name: string, slug: string, imageUrl?: string | null, cloudinaryPublicId?: string | null, media: Array<{ __typename?: 'ProductMedia', id: string, mediaType: ProductMediaType, url: string, sortOrder: number, cloudinaryPublicId?: string | null }> } }> }>, payment?: { __typename?: 'OrderPayment', status: PaymentStatus, amount: string, currency: string, capturedAt?: string | null, refunds: Array<{ __typename?: 'OrderRefund', status: RefundStatus, amount: string, requestedAt: string, refundedAt?: string | null }> } | null } | null };

export type RegisterUserMutationVariables = Exact<{
  email: Scalars['String']['input'];
  username: Scalars['String']['input'];
  name: Scalars['String']['input'];
  password: Scalars['String']['input'];
  role: SignupRole;
  storeName?: InputMaybe<Scalars['String']['input']>;
}>;


export type RegisterUserMutation = { __typename?: 'Mutation', register: { __typename?: 'User', id: string, email?: string | null, role: Role, store?: { __typename?: 'Store', id: string, name: string } | null } };

export type GetProductsQueryVariables = Exact<{ [key: string]: never; }>;


export type GetProductsQuery = { __typename?: 'Query', products: Array<{ __typename?: 'Product', id: string, name: string, slug: string, brand?: string | null, category: string, price: string, originalPrice?: string | null, rating?: number | null, reviewCount: number, description: string, imageUrl?: string | null, cloudinaryPublicId?: string | null, stock: number, isActive: boolean, storeId?: string | null }> };

export type GetMyStoreProductsQueryVariables = Exact<{
  includeInactive: Scalars['Boolean']['input'];
  search?: InputMaybe<Scalars['String']['input']>;
}>;


export type GetMyStoreProductsQuery = { __typename?: 'Query', myStoreProducts: Array<{ __typename?: 'Product', id: string, name: string, slug: string, brand?: string | null, category: string, price: string, originalPrice?: string | null, rating?: number | null, reviewCount: number, description: string, imageUrl?: string | null, cloudinaryPublicId?: string | null, stock: number, isActive: boolean, storeId?: string | null, media: Array<{ __typename?: 'ProductMedia', id: string, mediaType: ProductMediaType, url: string, sortOrder: number, cloudinaryPublicId?: string | null }> }> };

export type GetMyStoreQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyStoreQuery = { __typename?: 'Query', myStore?: { __typename?: 'Store', id: string, name: string, createdAt: string, updatedAt: string, products: Array<{ __typename?: 'Product', id: string, name: string, slug: string, brand?: string | null, category: string, price: string, originalPrice?: string | null, rating?: number | null, reviewCount: number, stock: number, isActive: boolean }> } | null };

export type GetStoresQueryVariables = Exact<{ [key: string]: never; }>;


export type GetStoresQuery = { __typename?: 'Query', stores: Array<{ __typename?: 'Store', id: string, name: string, createdAt: string, owner: { __typename?: 'User', id: string, name?: string | null }, products: Array<{ __typename?: 'Product', id: string, name: string, slug: string, brand?: string | null, category: string, price: string, originalPrice?: string | null, rating?: number | null, reviewCount: number, imageUrl?: string | null, isActive: boolean }> }> };

export type UpdateProductMutationVariables = Exact<{
  id: Scalars['String']['input'];
  name?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
  brand?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  category?: InputMaybe<Scalars['String']['input']>;
  price?: InputMaybe<Scalars['Decimal']['input']>;
  originalPrice?: InputMaybe<Scalars['Decimal']['input']>;
  rating?: InputMaybe<Scalars['Float']['input']>;
  reviewCount?: InputMaybe<Scalars['Int']['input']>;
  imageUrl?: InputMaybe<Scalars['String']['input']>;
  cloudinaryPublicId?: InputMaybe<Scalars['String']['input']>;
  images?: InputMaybe<Array<ProductImageInput> | ProductImageInput>;
  stock?: InputMaybe<Scalars['Int']['input']>;
  isActive?: InputMaybe<Scalars['Boolean']['input']>;
}>;


export type UpdateProductMutation = { __typename?: 'Mutation', updateProduct: { __typename?: 'Product', id: string, name: string, slug: string, brand?: string | null, category: string, price: string, originalPrice?: string | null, rating?: number | null, reviewCount: number, stock: number, isActive: boolean, storeId?: string | null } };

export type UpdateStoreMutationVariables = Exact<{
  name: Scalars['String']['input'];
}>;


export type UpdateStoreMutation = { __typename?: 'Mutation', updateStore: { __typename?: 'Store', id: string, name: string, updatedAt: string } };

export type BecomeSellerMutationVariables = Exact<{
  storeName: Scalars['String']['input'];
}>;


export type BecomeSellerMutation = { __typename?: 'Mutation', becomeSeller: { __typename?: 'Store', id: string, name: string } };

export type GetMySellerFulfillmentsQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMySellerFulfillmentsQuery = { __typename?: 'Query', mySellerFulfillments: Array<{ __typename?: 'OrderFulfillment', id: string, orderId: string, status: FulfillmentStatus, createdAt: string, updatedAt: string, items: Array<{ __typename?: 'OrderItem', id: string, quantity: number, price: string, product: { __typename?: 'Product', id: string, name: string } }> }> };

export type GetMySellerSalesOverviewQueryVariables = Exact<{
  range: SellerSalesRange;
}>;


export type GetMySellerSalesOverviewQuery = { __typename?: 'Query', mySellerSalesOverview: { __typename?: 'SellerSalesOverview', summary: { __typename?: 'SellerSalesSummary', grossSales: string, orderCount: number, unitsSold: number, averageOrderValue: string }, dailySales: Array<{ __typename?: 'SellerSalesDay', date: string, grossSales: string, orderCount: number }>, topProducts: Array<{ __typename?: 'SellerTopProduct', productId: string, productName: string, unitsSold: number, grossSales: string }> } };

export type UpdateSellerFulfillmentStatusMutationVariables = Exact<{
  id: Scalars['String']['input'];
  status: FulfillmentStatus;
}>;


export type UpdateSellerFulfillmentStatusMutation = { __typename?: 'Mutation', updateSellerFulfillmentStatus: { __typename?: 'OrderFulfillment', id: string, status: FulfillmentStatus, updatedAt: string, items: Array<{ __typename?: 'OrderItem', id: string, quantity: number, price: string, product: { __typename?: 'Product', id: string, name: string } }> } };

export type GetStorefrontProductsQueryVariables = Exact<{
  input?: InputMaybe<ProductsFilterInput>;
}>;


export type GetStorefrontProductsQuery = { __typename?: 'Query', products: Array<{ __typename?: 'Product', id: string, name: string, slug: string, brand?: string | null, description: string, category: string, price: string, originalPrice?: string | null, rating?: number | null, reviewCount: number, imageUrl?: string | null, stock: number, isActive: boolean, storeId?: string | null, store?: { __typename?: 'Store', id: string, name: string } | null }> };

export type GetProductQueryVariables = Exact<{
  id: Scalars['String']['input'];
}>;


export type GetProductQuery = { __typename?: 'Query', product?: { __typename?: 'Product', id: string, name: string, slug: string, brand?: string | null, description: string, category: string, price: string, originalPrice?: string | null, rating?: number | null, reviewCount: number, imageUrl?: string | null, stock: number, isActive: boolean, media: Array<{ __typename?: 'ProductMedia', id: string, mediaType: ProductMediaType, url: string, sortOrder: number }>, store?: { __typename?: 'Store', id: string, name: string } | null } | null };


export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}

export const CreateProductDocument = new TypedDocumentString(`
    mutation CreateProduct($name: String!, $slug: String, $brand: String, $description: String!, $category: String!, $price: Decimal!, $originalPrice: Decimal, $rating: Float, $reviewCount: Int, $stock: Int!, $imageUrl: String, $cloudinaryPublicId: String, $images: [ProductImageInput!], $storeId: String, $isActive: Boolean) {
  createProduct(
    name: $name
    slug: $slug
    brand: $brand
    description: $description
    category: $category
    price: $price
    originalPrice: $originalPrice
    rating: $rating
    reviewCount: $reviewCount
    stock: $stock
    imageUrl: $imageUrl
    cloudinaryPublicId: $cloudinaryPublicId
    images: $images
    storeId: $storeId
    isActive: $isActive
  ) {
    id
    name
    slug
    brand
    category
    price
    originalPrice
    rating
    reviewCount
    stock
    isActive
    storeId
  }
}
    `);

export const useCreateProductMutation = <
      TError = unknown,
      TContext = unknown
    >(options?: UseMutationOptions<CreateProductMutation, TError, CreateProductMutationVariables, TContext>) => {
    
    return useMutation<CreateProductMutation, TError, CreateProductMutationVariables, TContext>(
      {
    mutationKey: ['CreateProduct'],
    mutationFn: (variables?: CreateProductMutationVariables) => useCustomFetcher<CreateProductMutation, CreateProductMutationVariables>(CreateProductDocument, variables)(),
    ...options
  }
    )};

export const GetMeDocument = new TypedDocumentString(`
    query GetMe {
  me {
    id
    email
    name
    username
    role
    store {
      id
      name
    }
  }
}
    `);

export const useGetMeQuery = <
      TData = GetMeQuery,
      TError = unknown
    >(
      variables?: GetMeQueryVariables,
      options?: Omit<UseQueryOptions<GetMeQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMeQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetMeQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['GetMe'] : ['GetMe', variables],
    queryFn: useCustomFetcher<GetMeQuery, GetMeQueryVariables>(GetMeDocument, variables),
    ...options
  }
    )};

export const GetMyOrdersDocument = new TypedDocumentString(`
    query GetMyOrders {
  myOrders {
    id
    totalAmount
    status
    createdAt
    items {
      id
      quantity
      price
      product {
        id
        name
        slug
        imageUrl
        cloudinaryPublicId
        media {
          id
          mediaType
          url
          sortOrder
          cloudinaryPublicId
        }
      }
    }
  }
}
    `);

export const useGetMyOrdersQuery = <
      TData = GetMyOrdersQuery,
      TError = unknown
    >(
      variables?: GetMyOrdersQueryVariables,
      options?: Omit<UseQueryOptions<GetMyOrdersQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyOrdersQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetMyOrdersQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['GetMyOrders'] : ['GetMyOrders', variables],
    queryFn: useCustomFetcher<GetMyOrdersQuery, GetMyOrdersQueryVariables>(GetMyOrdersDocument, variables),
    ...options
  }
    )};

export const GetMyOrderDocument = new TypedDocumentString(`
    query GetMyOrder($id: String!) {
  myOrder(id: $id) {
    id
    totalAmount
    status
    createdAt
    updatedAt
    items {
      id
      quantity
      price
      product {
        id
        name
        slug
        imageUrl
        cloudinaryPublicId
        media {
          id
          mediaType
          url
          sortOrder
          cloudinaryPublicId
        }
      }
    }
    fulfillments {
      id
      status
      createdAt
      updatedAt
      storeName
      items {
        id
        quantity
        price
        product {
          id
          name
          slug
          imageUrl
          cloudinaryPublicId
          media {
            id
            mediaType
            url
            sortOrder
            cloudinaryPublicId
          }
        }
      }
    }
    payment {
      status
      amount
      currency
      capturedAt
      refunds {
        status
        amount
        requestedAt
        refundedAt
      }
    }
  }
}
    `);

export const useGetMyOrderQuery = <
      TData = GetMyOrderQuery,
      TError = unknown
    >(
      variables: GetMyOrderQueryVariables,
      options?: Omit<UseQueryOptions<GetMyOrderQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyOrderQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetMyOrderQuery, TError, TData>(
      {
    queryKey: ['GetMyOrder', variables],
    queryFn: useCustomFetcher<GetMyOrderQuery, GetMyOrderQueryVariables>(GetMyOrderDocument, variables),
    ...options
  }
    )};

export const RegisterUserDocument = new TypedDocumentString(`
    mutation RegisterUser($email: String!, $username: String!, $name: String!, $password: String!, $role: SignupRole!, $storeName: String) {
  register(
    email: $email
    username: $username
    name: $name
    password: $password
    role: $role
    storeName: $storeName
  ) {
    id
    email
    role
    store {
      id
      name
    }
  }
}
    `);

export const useRegisterUserMutation = <
      TError = unknown,
      TContext = unknown
    >(options?: UseMutationOptions<RegisterUserMutation, TError, RegisterUserMutationVariables, TContext>) => {
    
    return useMutation<RegisterUserMutation, TError, RegisterUserMutationVariables, TContext>(
      {
    mutationKey: ['RegisterUser'],
    mutationFn: (variables?: RegisterUserMutationVariables) => useCustomFetcher<RegisterUserMutation, RegisterUserMutationVariables>(RegisterUserDocument, variables)(),
    ...options
  }
    )};

export const GetProductsDocument = new TypedDocumentString(`
    query GetProducts {
  products {
    id
    name
    slug
    brand
    category
    price
    originalPrice
    rating
    reviewCount
    description
    imageUrl
    cloudinaryPublicId
    stock
    isActive
    storeId
  }
}
    `);

export const useGetProductsQuery = <
      TData = GetProductsQuery,
      TError = unknown
    >(
      variables?: GetProductsQueryVariables,
      options?: Omit<UseQueryOptions<GetProductsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetProductsQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetProductsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['GetProducts'] : ['GetProducts', variables],
    queryFn: useCustomFetcher<GetProductsQuery, GetProductsQueryVariables>(GetProductsDocument, variables),
    ...options
  }
    )};

export const GetMyStoreProductsDocument = new TypedDocumentString(`
    query GetMyStoreProducts($includeInactive: Boolean!, $search: String) {
  myStoreProducts(includeInactive: $includeInactive, search: $search) {
    id
    name
    slug
    brand
    category
    price
    originalPrice
    rating
    reviewCount
    description
    imageUrl
    cloudinaryPublicId
    media {
      id
      mediaType
      url
      sortOrder
      cloudinaryPublicId
    }
    stock
    isActive
    storeId
  }
}
    `);

export const useGetMyStoreProductsQuery = <
      TData = GetMyStoreProductsQuery,
      TError = unknown
    >(
      variables: GetMyStoreProductsQueryVariables,
      options?: Omit<UseQueryOptions<GetMyStoreProductsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyStoreProductsQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetMyStoreProductsQuery, TError, TData>(
      {
    queryKey: ['GetMyStoreProducts', variables],
    queryFn: useCustomFetcher<GetMyStoreProductsQuery, GetMyStoreProductsQueryVariables>(GetMyStoreProductsDocument, variables),
    ...options
  }
    )};

export const GetMyStoreDocument = new TypedDocumentString(`
    query GetMyStore {
  myStore {
    id
    name
    createdAt
    updatedAt
    products {
      id
      name
      slug
      brand
      category
      price
      originalPrice
      rating
      reviewCount
      stock
      isActive
    }
  }
}
    `);

export const useGetMyStoreQuery = <
      TData = GetMyStoreQuery,
      TError = unknown
    >(
      variables?: GetMyStoreQueryVariables,
      options?: Omit<UseQueryOptions<GetMyStoreQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyStoreQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetMyStoreQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['GetMyStore'] : ['GetMyStore', variables],
    queryFn: useCustomFetcher<GetMyStoreQuery, GetMyStoreQueryVariables>(GetMyStoreDocument, variables),
    ...options
  }
    )};

export const GetStoresDocument = new TypedDocumentString(`
    query GetStores {
  stores {
    id
    name
    createdAt
    owner {
      id
      name
    }
    products {
      id
      name
      slug
      brand
      category
      price
      originalPrice
      rating
      reviewCount
      imageUrl
      isActive
    }
  }
}
    `);

export const useGetStoresQuery = <
      TData = GetStoresQuery,
      TError = unknown
    >(
      variables?: GetStoresQueryVariables,
      options?: Omit<UseQueryOptions<GetStoresQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetStoresQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetStoresQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['GetStores'] : ['GetStores', variables],
    queryFn: useCustomFetcher<GetStoresQuery, GetStoresQueryVariables>(GetStoresDocument, variables),
    ...options
  }
    )};

export const UpdateProductDocument = new TypedDocumentString(`
    mutation UpdateProduct($id: String!, $name: String, $slug: String, $brand: String, $description: String, $category: String, $price: Decimal, $originalPrice: Decimal, $rating: Float, $reviewCount: Int, $imageUrl: String, $cloudinaryPublicId: String, $images: [ProductImageInput!], $stock: Int, $isActive: Boolean) {
  updateProduct(
    id: $id
    name: $name
    slug: $slug
    brand: $brand
    description: $description
    category: $category
    price: $price
    originalPrice: $originalPrice
    rating: $rating
    reviewCount: $reviewCount
    imageUrl: $imageUrl
    cloudinaryPublicId: $cloudinaryPublicId
    images: $images
    stock: $stock
    isActive: $isActive
  ) {
    id
    name
    slug
    brand
    category
    price
    originalPrice
    rating
    reviewCount
    stock
    isActive
    storeId
  }
}
    `);

export const useUpdateProductMutation = <
      TError = unknown,
      TContext = unknown
    >(options?: UseMutationOptions<UpdateProductMutation, TError, UpdateProductMutationVariables, TContext>) => {
    
    return useMutation<UpdateProductMutation, TError, UpdateProductMutationVariables, TContext>(
      {
    mutationKey: ['UpdateProduct'],
    mutationFn: (variables?: UpdateProductMutationVariables) => useCustomFetcher<UpdateProductMutation, UpdateProductMutationVariables>(UpdateProductDocument, variables)(),
    ...options
  }
    )};

export const UpdateStoreDocument = new TypedDocumentString(`
    mutation UpdateStore($name: String!) {
  updateStore(name: $name) {
    id
    name
    updatedAt
  }
}
    `);

export const useUpdateStoreMutation = <
      TError = unknown,
      TContext = unknown
    >(options?: UseMutationOptions<UpdateStoreMutation, TError, UpdateStoreMutationVariables, TContext>) => {
    
    return useMutation<UpdateStoreMutation, TError, UpdateStoreMutationVariables, TContext>(
      {
    mutationKey: ['UpdateStore'],
    mutationFn: (variables?: UpdateStoreMutationVariables) => useCustomFetcher<UpdateStoreMutation, UpdateStoreMutationVariables>(UpdateStoreDocument, variables)(),
    ...options
  }
    )};

export const BecomeSellerDocument = new TypedDocumentString(`
    mutation BecomeSeller($storeName: String!) {
  becomeSeller(storeName: $storeName) {
    id
    name
  }
}
    `);

export const useBecomeSellerMutation = <
      TError = unknown,
      TContext = unknown
    >(options?: UseMutationOptions<BecomeSellerMutation, TError, BecomeSellerMutationVariables, TContext>) => {
    
    return useMutation<BecomeSellerMutation, TError, BecomeSellerMutationVariables, TContext>(
      {
    mutationKey: ['BecomeSeller'],
    mutationFn: (variables?: BecomeSellerMutationVariables) => useCustomFetcher<BecomeSellerMutation, BecomeSellerMutationVariables>(BecomeSellerDocument, variables)(),
    ...options
  }
    )};

export const GetMySellerFulfillmentsDocument = new TypedDocumentString(`
    query GetMySellerFulfillments {
  mySellerFulfillments {
    id
    orderId
    status
    createdAt
    updatedAt
    items {
      id
      quantity
      price
      product {
        id
        name
      }
    }
  }
}
    `);

export const useGetMySellerFulfillmentsQuery = <
      TData = GetMySellerFulfillmentsQuery,
      TError = unknown
    >(
      variables?: GetMySellerFulfillmentsQueryVariables,
      options?: Omit<UseQueryOptions<GetMySellerFulfillmentsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMySellerFulfillmentsQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetMySellerFulfillmentsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['GetMySellerFulfillments'] : ['GetMySellerFulfillments', variables],
    queryFn: useCustomFetcher<GetMySellerFulfillmentsQuery, GetMySellerFulfillmentsQueryVariables>(GetMySellerFulfillmentsDocument, variables),
    ...options
  }
    )};

export const GetMySellerSalesOverviewDocument = new TypedDocumentString(`
    query GetMySellerSalesOverview($range: SellerSalesRange!) {
  mySellerSalesOverview(range: $range) {
    summary {
      grossSales
      orderCount
      unitsSold
      averageOrderValue
    }
    dailySales {
      date
      grossSales
      orderCount
    }
    topProducts {
      productId
      productName
      unitsSold
      grossSales
    }
  }
}
    `);

export const useGetMySellerSalesOverviewQuery = <
      TData = GetMySellerSalesOverviewQuery,
      TError = unknown
    >(
      variables: GetMySellerSalesOverviewQueryVariables,
      options?: Omit<UseQueryOptions<GetMySellerSalesOverviewQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMySellerSalesOverviewQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetMySellerSalesOverviewQuery, TError, TData>(
      {
    queryKey: ['GetMySellerSalesOverview', variables],
    queryFn: useCustomFetcher<GetMySellerSalesOverviewQuery, GetMySellerSalesOverviewQueryVariables>(GetMySellerSalesOverviewDocument, variables),
    ...options
  }
    )};

export const UpdateSellerFulfillmentStatusDocument = new TypedDocumentString(`
    mutation UpdateSellerFulfillmentStatus($id: String!, $status: FulfillmentStatus!) {
  updateSellerFulfillmentStatus(id: $id, status: $status) {
    id
    status
    updatedAt
    items {
      id
      quantity
      price
      product {
        id
        name
      }
    }
  }
}
    `);

export const useUpdateSellerFulfillmentStatusMutation = <
      TError = unknown,
      TContext = unknown
    >(options?: UseMutationOptions<UpdateSellerFulfillmentStatusMutation, TError, UpdateSellerFulfillmentStatusMutationVariables, TContext>) => {
    
    return useMutation<UpdateSellerFulfillmentStatusMutation, TError, UpdateSellerFulfillmentStatusMutationVariables, TContext>(
      {
    mutationKey: ['UpdateSellerFulfillmentStatus'],
    mutationFn: (variables?: UpdateSellerFulfillmentStatusMutationVariables) => useCustomFetcher<UpdateSellerFulfillmentStatusMutation, UpdateSellerFulfillmentStatusMutationVariables>(UpdateSellerFulfillmentStatusDocument, variables)(),
    ...options
  }
    )};

export const GetStorefrontProductsDocument = new TypedDocumentString(`
    query GetStorefrontProducts($input: ProductsFilterInput) {
  products(input: $input) {
    id
    name
    slug
    brand
    description
    category
    price
    originalPrice
    rating
    reviewCount
    imageUrl
    stock
    isActive
    storeId
    store {
      id
      name
    }
  }
}
    `);

export const useGetStorefrontProductsQuery = <
      TData = GetStorefrontProductsQuery,
      TError = unknown
    >(
      variables?: GetStorefrontProductsQueryVariables,
      options?: Omit<UseQueryOptions<GetStorefrontProductsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetStorefrontProductsQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetStorefrontProductsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['GetStorefrontProducts'] : ['GetStorefrontProducts', variables],
    queryFn: useCustomFetcher<GetStorefrontProductsQuery, GetStorefrontProductsQueryVariables>(GetStorefrontProductsDocument, variables),
    ...options
  }
    )};

export const GetProductDocument = new TypedDocumentString(`
    query GetProduct($id: String!) {
  product(id: $id) {
    id
    name
    slug
    brand
    description
    category
    price
    originalPrice
    rating
    reviewCount
    imageUrl
    media {
      id
      mediaType
      url
      sortOrder
    }
    stock
    isActive
    store {
      id
      name
    }
  }
}
    `);

export const useGetProductQuery = <
      TData = GetProductQuery,
      TError = unknown
    >(
      variables: GetProductQueryVariables,
      options?: Omit<UseQueryOptions<GetProductQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetProductQuery, TError, TData>['queryKey'] }
    ) => {
    
    return useQuery<GetProductQuery, TError, TData>(
      {
    queryKey: ['GetProduct', variables],
    queryFn: useCustomFetcher<GetProductQuery, GetProductQueryVariables>(GetProductDocument, variables),
    ...options
  }
    )};
