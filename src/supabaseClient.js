import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Remember if we arrived from an invite / password-reset email link (read before the client clears the URL)
const hash = new URLSearchParams(window.location.hash.slice(1))
export const arrivedFromEmailLink = ['invite', 'recovery'].includes(hash.get('type'))

export const isConfigured = Boolean(url && key)

export const supabase = isConfigured
  ? createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true } })
  : null
