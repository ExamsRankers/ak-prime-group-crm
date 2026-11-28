import { z } from "zod";

/**
 * PRIME CRM - Request Validation
 */

// Indian mobile number validation
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Invalid Indian mobile number");

// Email validation
export const emailSchema = z
  .string()
  .trim()
  .email("Invalid email address")
  .transform((value) => value.toLowerCase());

// Login request validation
export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long")
});

// Company registration validation
export const companySchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Company name is required")
    .max(100, "Company name is too long"),

  ownerName: z
    .string()
    .trim()
    .min(2, "Owner name is required")
    .max(100),

  email: emailSchema,

  phone: phoneSchema,

  subdomain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])?$/,
      "Invalid company subdomain"
    )
});

// Lead creation validation
export const leadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Lead name is required")
    .max(100),

  phone: phoneSchema,

  email: emailSchema.optional().or(z.literal("")),

  source: z
    .string()
    .trim()
    .min(1, "Lead source is required")
    .max(50),

  notes: z
    .string()
    .trim()
    .max(1000)
    .optional()
});

// User creation validation
export const userSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name is required")
    .max(100),

  email: emailSchema,

  phone: phoneSchema,

  role: z.enum([
    "company_admin",
    "manager",
    "team_leader",
    "telecaller"
  ])
});

// Generic validation helper
export function validateData(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    return {
      success: false,
      data: null,
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    };
  }

  return {
    success: true,
    data: result.data,
    errors: []
  };
}
