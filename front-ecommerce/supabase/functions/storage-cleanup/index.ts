import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
})

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anon || !service) return json({ error: 'Storage cleanup is not configured.' }, 500)

  const verifier = createClient(url, anon, { auth: { persistSession: false } })
  const { data: valid, error: authError } = await verifier.rpc('validate_vendor_cnic_retention_cron_token', {
    p_token: req.headers.get('x-cron-token') ?? '',
  })
  if (authError || valid !== true) return json({ error: 'Scheduled job authentication failed.' }, 401)

  const admin = createClient(url, service, { auth: { persistSession: false } })
  const { error: sweepError } = await admin.rpc('enqueue_unreferenced_storage_objects', { p_limit: 500 })
  if (sweepError) return json({ error: 'Could not scan for abandoned Storage uploads.' }, 500)
  const { data: batch, error: claimError } = await admin.rpc('claim_storage_cleanup_batch', { p_limit: 100 })
  if (claimError) return json({ error: 'Could not claim storage cleanup work.' }, 500)

  let completed = 0
  let failed = 0
  for (const item of batch ?? []) {
    const bucket = String(item.bucket_id ?? '')
    const path = String(item.object_path ?? '')
    let failure: string | null = null
    if (!bucket || !path) failure = 'Missing bucket or object path.'
    else {
      const { error } = await admin.storage.from(bucket).remove([path])
      if (error) failure = error.message || 'Storage object deletion failed.'
    }
    const { error: finishError } = await admin.rpc('complete_storage_cleanup_item', {
      p_queue_id: item.queue_id,
      p_success: failure === null,
      p_error: failure,
    })
    if (finishError || failure) failed++
    else completed++
  }
  return json({ ok: failed === 0, processed: (batch ?? []).length, completed, failed })
})
