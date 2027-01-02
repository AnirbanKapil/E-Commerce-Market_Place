import { gql } from "graphql-tag";


export const GET_ME = gql(`
  query GetMe {
    me {
      id
      email
      name
      username
      role
      store { id name }
    }
  }
`)

export const GET_MY_ORDERS = gql`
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
`

export const GET_MY_ORDER = gql`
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
`

export const REGISTER_USER = gql(`
  mutation RegisterUser($email: String!, $username: String!, $name: String!, $password: String!, $role: SignupRole!, $storeName: String) {
    register(email: $email, username: $username, name: $name, password: $password, role: $role, storeName: $storeName) {
      id
      email
      role
      store { id name }
    }
  }
`)

export const GET_PRODUCTS = gql`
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
`

export const GET_MY_STORE_PRODUCTS = gql`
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
`

export const GET_MY_STORE = gql`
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
`

export const GET_STORES = gql`
  query GetStores {
    stores {
      id
      name
      createdAt
      owner { id name }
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
`

export const UPDATE_PRODUCT_MUTATION = gql`
  mutation UpdateProduct($id: String!, $name: String, $slug: String, $brand: String, $description: String, $category: String, $price: Decimal, $originalPrice: Decimal, $rating: Float, $reviewCount: Int, $imageUrl: String, $cloudinaryPublicId: String, $images: [ProductImageInput!], $stock: Int, $isActive: Boolean) {
    updateProduct(id: $id, name: $name, slug: $slug, brand: $brand, description: $description, category: $category, price: $price, originalPrice: $originalPrice, rating: $rating, reviewCount: $reviewCount, imageUrl: $imageUrl, cloudinaryPublicId: $cloudinaryPublicId, images: $images, stock: $stock, isActive: $isActive) {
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
`

export const UPDATE_STORE_MUTATION = gql`
  mutation UpdateStore($name: String!) {
    updateStore(name: $name) {
      id
      name
      updatedAt
    }
  }
`

export const BECOME_SELLER_MUTATION = gql`
  mutation BecomeSeller($storeName: String!) {
    becomeSeller(storeName: $storeName) {
      id
      name
    }
  }
`

export const GET_MY_SELLER_FULFILLMENTS = gql`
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
`

export const GET_MY_SELLER_SALES_OVERVIEW = gql`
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
`

export const UPDATE_SELLER_FULFILLMENT_STATUS = gql`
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
`

