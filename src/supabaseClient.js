import { createClient } from '@supabase/supabase-js'

// Clean up common copy-paste mistakes: spaces, quotes, trailing slash or /rest/v1
const clean = (v) => (v || '').trim().replace(/^['"]|['"]$/g, '').trim()
const url = clean(import.meta.env.VITE_SUPABASE_URL).replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '')
const key = clean(import.meta.env.VITE_SUPABASE_ANON_KEY)

// Remember if we arrived from an invite / password-reset email link (read before the client clears the URL)
const hash = new URLSearchParams(window.location.hash.slice(1))
export const arrivedFromEmailLink = ['invite', 'recovery'].includes(hash.get('type'))

// An expired or already used email link comes back with an error instead of a login
export const linkFailed = hash.has('error') || hash.has('error_code')

export const isConfigured = Boolean(url && key && /^https:\/\//.test(url))
export const configInfo = { url, hasKey: Boolean(key) }

export const supabase = isConfigured
  ? createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true } })
  : null
