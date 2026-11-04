import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string({ error: "DATABASE_URL est obligatoire" }).min(1, "DATABASE_URL est obligatoire"),
  SHADOW_DATABASE_URL: z.string().optional(),
  TEST_DATABASE_URL: z.string().optional(),
  JWT_SECRET: z
    .string({ error: "JWT_SECRET est obligatoire" })
    .min(16, "JWT_SECRET doit contenir au moins 16 caractères"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(14).default(10),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  UPLOAD_DIR: z.string().default("./uploads"),
  PUBLIC_BASE_URL: z.string().default("http://localhost:3000"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_PUBLIC_BASE_URL: z.string().optional(),
  RATE_LIMIT_GLOBAL: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_AUTH: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_PUBLIC: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
});

export type Config = z.infer<typeof schema>;

export class ConfigError extends Error {
  constructor(public readonly variables: string[], message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const variables = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))];
    const detail = parsed.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`).join("; ");
    throw new ConfigError(variables, `Configuration invalide — ${detail}`);
  }
  const config = parsed.data;
  if (config.NODE_ENV === "production") {
    if (!config.CORS_ORIGIN) throw new ConfigError(["CORS_ORIGIN"], "Configuration invalide — CORS_ORIGIN est obligatoire en production");
    if (config.CORS_ORIGIN.trim() === "*") throw new ConfigError(["CORS_ORIGIN"], "Configuration invalide — CORS_ORIGIN ne peut pas valoir * en production");
  }
  if (config.STORAGE_DRIVER === "s3") {
    const missing = (["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_BASE_URL"] as const).filter((k) => !config[k]);
    if (missing.length) throw new ConfigError([...missing], `Configuration invalide — variables S3 manquantes : ${missing.join(", ")}`);
  }
  return config;
}
