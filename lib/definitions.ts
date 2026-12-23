import * as z from "zod";

export const SignupFormSchema = z.object({
  name: z
    .string()
    .min(2, { message: "Name must be at least 2 characters long." })
    .trim(),

  gender: z
    .string()
    .min(1, { message: "Gender is required." }),

  dob: z
    .string()
    .min(1, { message: "Date of birth is required." })
    .refine((date) => !isNaN(Date.parse(date)), {
      message: "Invalid date format.",
    }),

  email: z
    .string()
    .email({ message: "Please enter a valid email." })
    .trim(),

  password: z
    .string()
    .min(8, { message: "Password must be at least 8 characters long." })
    .regex(/[a-zA-Z]/, {
      message: "Password must contain at least one letter.",
    })
    .regex(/[0-9]/, {
      message: "Password must contain at least one number.",
    })
    .regex(/[^a-zA-Z0-9]/, {
      message: "Password must contain at least one special character.",
    })
    .trim(),


  contact_no: z
    .string()
    .min(10, { message: "Contact number must be at least 10 digits." })
    .max(15, { message: "Contact number must not exceed 15 digits." }),
});

export type FormState =
  | {
    errors?: {
      name?: string[];
      gender?: string[];
      dob?: string[];
      email?: string[];
      password?: string[];
      contact_no?: string[];
    };
    message?: string;
  }
  | undefined;
