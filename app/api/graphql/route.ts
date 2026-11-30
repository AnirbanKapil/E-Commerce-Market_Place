import { ApolloServer } from "@apollo/server";
import { startServerAndCreateNextHandler } from "@as-integrations/next";
import { NextRequest } from 'next/server';
import { authOptions } from "../auth/[...nextauth]/options";
import { getServerSession } from "next-auth/next"
import { schema } from '@/graphql'
import  prisma from "@/lib/prisma"
import { GraphQLError } from 'graphql'



const server = new ApolloServer({
  schema,
  formatError: (formattedError, error: unknown) => {
    const originalError = error instanceof GraphQLError ? error.originalError : undefined
    const errorCode = originalError && 'code' in originalError ? originalError.code : undefined

    if (errorCode === 'P2002') {
      return {
        ...formattedError,
        message: 'This account username or email is already taken. Please try another one.',
      }
    }

    
    if (errorCode === 'P2025') {
      return {
        ...formattedError,
        message: 'The requested item could not be found in our store inventory.',
      }
    }

    
    if (formattedError.extensions?.code === 'INTERNAL_SERVER_ERROR') {
      return {
        ...formattedError,
        message: 'Something went wrong on our server. Our team has been notified.',
      }
    }
    return formattedError
  },
});

const handler = startServerAndCreateNextHandler<NextRequest>(server, {
  context: async () => {
  
    const session = await getServerSession(authOptions)
     return {
      prisma,
      session,
      user: session?.user?.id && session.user.role ? {
        id: session.user.id,
        role: session.user.role,
      } : undefined,
    };
  },
});

export async function GET(request: NextRequest): Promise<Response> {
  return handler(request);
}

export async function POST(request: NextRequest): Promise<Response> {
  return handler(request);
}