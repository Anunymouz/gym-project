import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Not env(): that throws when it's missing, and `prisma generate` (typecheck, build) needs no database.
    url: process.env.DATABASE_URL ?? '',
  },
});
