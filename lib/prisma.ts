

import { PrismaClient as BasePrismaClient } from "../app/generated/prisma/client"; 
import { PrismaPg } from "@prisma/adapter-pg"; 

const globalForPrisma = global as unknown as {
  prisma?: BasePrismaClient;
}; 

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!, 
}); 


const prisma =
  globalForPrisma.prisma ||
  new BasePrismaClient({
    adapter, 
  }); 

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma; 

export default prisma;
