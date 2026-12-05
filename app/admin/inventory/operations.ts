
import { gql } from 'graphql-tag'

export const CREATE_PRODUCT_MUTATION = gql`
  mutation CreateProduct($name: String!, $description: String!, $category: String!, $price: Float!, $stock: Int!, $imageUrl: String, $cloudinaryPublicId: String, $images: [ProductImageInput!], $storeId: String, $isActive: Boolean) {
    createProduct(name: $name, description: $description, category: $category, price: $price, imageUrl: $imageUrl, cloudinaryPublicId: $cloudinaryPublicId, images: $images, stock: $stock, storeId: $storeId, isActive: $isActive) {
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
