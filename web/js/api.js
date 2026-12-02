import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
export const configured = !SUPABASE_URL.startsWith('ISI_');
export const sb = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
export async function rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw new Error(error.message); return data; }
export async function q(p) { const { data, error } = await p; if (error) throw new Error(error.message); return data; }
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
