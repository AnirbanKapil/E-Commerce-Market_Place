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
      category
      price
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
      category
      price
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
        category
        price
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
        category
        price
        imageUrl
        isActive
      }
    }
  }
`

export const UPDATE_PRODUCT_MUTATION = gql`
  mutation UpdateProduct($id: String!, $name: String, $description: String, $category: String, $price: Float, $imageUrl: String, $cloudinaryPublicId: String, $images: [ProductImageInput!], $stock: Int, $isActive: Boolean) {
    updateProduct(id: $id, name: $name, description: $description, category: $category, price: $price, imageUrl: $imageUrl, cloudinaryPublicId: $cloudinaryPublicId, images: $images, stock: $stock, isActive: $isActive) {
      id
      name
      category
      price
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

