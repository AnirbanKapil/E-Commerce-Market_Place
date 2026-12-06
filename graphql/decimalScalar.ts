import { GraphQLError, GraphQLScalarType, Kind } from 'graphql'
import { Prisma } from '@/app/generated/prisma/client'

function parseDecimalInput(value: unknown): Prisma.Decimal {
  if (typeof value !== 'string' || !/^-?\d+(?:\.\d{1,2})?$/.test(value)) {
    throw new GraphQLError('Decimal values must be strings with at most two fractional digits')
  }

  const decimal = new Prisma.Decimal(value)
  if (!decimal.isFinite() || decimal.abs().greaterThan('99999999.99')) {
    throw new GraphQLError('Decimal value exceeds the supported range')
  }
  return decimal
}

export const decimalScalar = new GraphQLScalarType({
  name: 'Decimal',
  description: 'A money value serialized as a decimal string.',
  serialize(value: unknown): string {
    let decimal: Prisma.Decimal
    try {
      decimal = new Prisma.Decimal(String(value))
    } catch {
      throw new GraphQLError('Unable to serialize this value as Decimal')
    }
    if (!decimal.isFinite()) throw new GraphQLError('Unable to serialize a non-finite Decimal')
    return decimal.toFixed(2)
  },
  parseValue: parseDecimalInput,
  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) {
      throw new GraphQLError('Decimal inputs must be string literals')
    }
    return parseDecimalInput(ast.value)
  },
})
