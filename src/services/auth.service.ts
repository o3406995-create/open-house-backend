import bcrypt from "bcrypt"
import jwt from "jsonwebtoken"
import { userRepository } from "../repositories/user.repository.js"
import { activityLogRepository } from "../repositories/activityLog.repository.js"
import { AppError } from "../lib/AppError.js"
import type { RegisterInput, LoginInput } from "../validators/auth.validator.js"
import {
  BCRYPT_SALT_ROUNDS,
  JWT_TTL_SECONDS,
  AUTH_ERROR_ACCOUNT_DISABLED,
  AUTH_ERROR_INVALID_CREDENTIALS,
} from "../constants/auth.js"
import { ACCOUNT_STATUS_ACTIVE } from "../constants/account.js"

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

function generateToken(user: { user_id: number | string; role: string }): string {
  return jwt.sign(
    {
      sub: String(user.user_id),
      role: user.role,
    },
    requireEnv("JWT_SECRET"),
    { expiresIn: JWT_TTL_SECONDS },
  )
}

interface RequestMeta {
  ip_address?: string | undefined
  user_agent?: string | undefined
}

async function logActivity(
  action: "REGISTER" | "LOGIN",
  success: boolean,
  message: string,
  meta: RequestMeta,
  user_id?: number,
): Promise<void> {
  try {
    await activityLogRepository.create({
      user_id,
      action,
      success,
      message,
      ip_address: meta.ip_address,
      user_agent: meta.user_agent,
    })
  } catch (err) {
    console.error(`Failed to log ${action} activity:`, err)
  }
}

export const authService = {
  register: async (input: RegisterInput, meta: RequestMeta) => {
    // findByEmail includes soft-deleted accounts, so a deleted account's email
    // cannot be re-registered (409).
    const existingUser = await userRepository.findByEmail(input.email)

    if (existingUser) {
      await logActivity("REGISTER", false, "Email already registered", meta)
      throw new AppError("Email is already registered.", 409)
    }

    const password_hash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS)

    const user = await userRepository.create({
      name: input.name,
      email: input.email,
      password_hash,
    })

    const token = generateToken(user)

    await logActivity("REGISTER", true, "User registered successfully", meta, user.user_id)

    const { password_hash: _omit, ...safeUser } = user
    return { token, user: safeUser }
  },

  login: async (input: LoginInput, meta: RequestMeta) => {
    const user = await userRepository.findByEmail(input.email)

    if (!user) {
      await logActivity("LOGIN", false, `Login attempt with unregistered email: ${input.email}`, meta)
      throw new AppError(AUTH_ERROR_INVALID_CREDENTIALS, 401)
    }

    const isPasswordValid = await bcrypt.compare(input.password, user.password_hash)

    if (!isPasswordValid) {
      await logActivity("LOGIN", false, "Incorrect password", meta, user.user_id)
      throw new AppError(AUTH_ERROR_INVALID_CREDENTIALS, 401)
    }

    // Deleted accounts get the same generic failure as bad credentials,
    // so the response never reveals that the account was deleted.
    if (user.is_deleted) {
      await logActivity("LOGIN", false, "Login attempt on deleted account", meta, user.user_id)
      throw new AppError(AUTH_ERROR_INVALID_CREDENTIALS, 401)
    }

    if (user.status !== ACCOUNT_STATUS_ACTIVE) {
      await logActivity("LOGIN", false, "Account is disabled", meta, user.user_id)
      throw new AppError(AUTH_ERROR_ACCOUNT_DISABLED, 403)
    }

    const token = generateToken(user)

    await logActivity("LOGIN", true, "User logged in successfully", meta, user.user_id)

    const { password_hash: _omit, ...safeUser } = user

    return { token, user: safeUser }
  },

  getCurrentUser: async (userId: string) => {
    const user = await userRepository.findActiveById(Number(userId))

    if (!user) {
      throw new AppError("User not found.", 404)
    }

    const { password_hash: _omit, ...safeUser } = user
    return safeUser
  },
}