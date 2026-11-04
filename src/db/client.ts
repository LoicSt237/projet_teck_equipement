import { PrismaClient } from "@prisma/client";

/** Client Prisma unique de l'application (D1) : tous les repositories l'importent d'ici. */
export const prisma = new PrismaClient();

export type Db = PrismaClient;
