import { NextResponse } from 'next/server'
import type { SessionData } from '@/lib/auth'
import {
  canAccessMenu,
  canAccessSettingsPage,
  canMutateMenu,
  canMutateSettingsPage,
  isDeveloperRole,
  type AppMenuKey,
  type AppSettingsKey,
} from '@/lib/access'

export function unauthorizedResponse() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

export function forbiddenResponse(message = 'Forbidden') {
  return NextResponse.json({ error: message }, { status: 403 })
}

export function ensureMenuAccess(session: SessionData | null, menu: AppMenuKey) {
  if (!session) return unauthorizedResponse()
  if (
    !canAccessMenu(
      session.user.role,
      menu,
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  ) {
    return forbiddenResponse()
  }
  return null
}

export function ensureMenuMutation(session: SessionData | null, menu: AppMenuKey) {
  if (!session) return unauthorizedResponse()
  if (
    !canAccessMenu(
      session.user.role,
      menu,
      session.user.position,
      session.user.subdivision,
      session.user.division
    ) ||
    !canMutateMenu(
      session.user.role,
      menu,
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  ) {
    return forbiddenResponse()
  }
  return null
}

export function ensureSettingsPageAccess(session: SessionData | null, page: AppSettingsKey) {
  if (!session) return unauthorizedResponse()
  if (!canAccessSettingsPage(session.user.role, page, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }
  return null
}

export function ensureSettingsPageMutation(session: SessionData | null, page: AppSettingsKey) {
  if (!session) return unauthorizedResponse()
  if (
    !canAccessSettingsPage(session.user.role, page, session.user.position, session.user.subdivision, session.user.division) ||
    !canMutateSettingsPage(session.user.role, page, session.user.position, session.user.subdivision, session.user.division)
  ) {
    return forbiddenResponse()
  }
  return null
}

export function ensureDeveloperAccess(session: SessionData | null) {
  if (!session) return unauthorizedResponse()
  if (!isDeveloperRole(session.user.role)) return forbiddenResponse()
  return null
}

export function requireSession(session: SessionData | null): SessionData {
  if (!session) {
    throw new Error('Session is required')
  }
  return session
}
