import {
  ALLOWED_EMAIL_ERROR_MESSAGE,
  isAllowedRegistrationEmail,
} from "./email";

export const MIN_PASSWORD_LENGTH = 8;

/** Match the server's Unicode character count and bcrypt's UTF-8 byte limit. */
export function newPasswordError(password: string): string | null {
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (new TextEncoder().encode(password).length > 72) {
    return "Use no more than 72 bytes for your password.";
  }
  return null;
}

export type AuthFieldName =
  | "username"
  | "email"
  | "password"
  | "confirmPassword"
  | "invitationCode"
  | "verificationCode";

/** The first failing rule, tied to the field the user should fix. */
export interface AuthFieldError {
  field: AuthFieldName;
  message: string;
}

export function validateLogin(input: {
  username: string;
  password: string;
}): AuthFieldError | null {
  if (!input.username.trim()) {
    return { field: "username", message: "Enter your username." };
  }
  if (!input.password) {
    return { field: "password", message: "Enter your password." };
  }
  return null;
}

export function validatePasswordReset(input: {
  password: string;
  confirmPassword: string;
}): AuthFieldError | null {
  const passwordError = newPasswordError(input.password);
  if (passwordError) return { field: "password", message: passwordError };
  if (input.password !== input.confirmPassword) {
    return {
      field: "confirmPassword",
      message: "Passwords don’t match. Re-enter the same password.",
    };
  }
  return null;
}

export function validateRegistration(input: {
  username: string;
  normalizedEmail: string;
  password: string;
  confirmPassword: string;
  invitationCode: string;
  requireInvitationCode: boolean;
}): AuthFieldError | null {
  if (!input.username.trim()) {
    return { field: "username", message: "Choose a username." };
  }
  if (!input.normalizedEmail) {
    return { field: "email", message: "Enter your Aptiv email address." };
  }
  if (!isAllowedRegistrationEmail(input.normalizedEmail)) {
    return { field: "email", message: ALLOWED_EMAIL_ERROR_MESSAGE };
  }
  const passwordError = validatePasswordReset(input);
  if (passwordError) return passwordError;
  if (input.requireInvitationCode && !input.invitationCode.trim()) {
    return {
      field: "invitationCode",
      message: "Enter the invitation code from your administrator.",
    };
  }
  return null;
}

export function validateVerificationCode(code: string): AuthFieldError | null {
  return /^\d{6}$/.test(code.trim())
    ? null
    : {
        field: "verificationCode",
        message: "Enter the 6-digit code from your email.",
      };
}
