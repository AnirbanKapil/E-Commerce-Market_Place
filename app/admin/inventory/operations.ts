
import { gql } from 'graphql-tag'

export const CREATE_PRODUCT_MUTATION = gql`
  mutation CreateProduct($name: String!, $slug: String, $brand: String, $description: String!, $category: String!, $price: Decimal!, $originalPrice: Decimal, $rating: Float, $reviewCount: Int, $stock: Int!, $imageUrl: String, $cloudinaryPublicId: String, $images: [ProductImageInput!], $storeId: String, $isActive: Boolean) {
    createProduct(name: $name, slug: $slug, brand: $brand, description: $description, category: $category, price: $price, originalPrice: $originalPrice, rating: $rating, reviewCount: $reviewCount, stock: $stock, imageUrl: $imageUrl, cloudinaryPublicId: $cloudinaryPublicId, images: $images, storeId: $storeId, isActive: $isActive) {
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
