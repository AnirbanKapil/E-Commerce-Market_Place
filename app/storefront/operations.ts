

import { gql } from 'graphql-tag';

export const GET_STOREFRONT_PRODUCTS = gql`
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
      store { id name }
    }
  }
`;

export const GET_PRODUCT = gql`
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
`;

