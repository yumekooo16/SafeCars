import { createClient } from '@supabase/supabase-js'

const BUCKET = 'vehicle-images'

export function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceKey) {
    throw new Error('Variables d\'environnement Supabase manquantes (URL ou SERVICE_ROLE_KEY)')
  }

  return createClient(supabaseUrl, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

/**
 * Garantit que le bucket public vehicle-images existe.
 */
export async function ensureVehicleImagesBucket(supabase = getSupabaseAdmin()) {
  const { data: buckets, error: listError } = await supabase.storage.listBuckets()
  if (listError) throw listError

  const exists = (buckets || []).some((b) => b.name === BUCKET)
  if (!exists) {
    const { error: createError } = await supabase.storage.createBucket(BUCKET, {
      public: true,
      fileSizeLimit: 50 * 1024 * 1024,
    })
    if (createError && !/already exists/i.test(createError.message || '')) {
      throw createError
    }
  } else {
    const { error: updateError } = await supabase.storage.updateBucket(BUCKET, {
      public: true,
    })
    // Ne pas bloquer l'upload si le bucket existe déjà mais que l'update échoue.
    if (updateError) {
      console.warn('Impossible de forcer le bucket en public:', updateError.message)
    }
  }

  return BUCKET
}

export function getPublicVehicleImageUrl(path) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')
  if (!base || !path) return null
  const clean = String(path).replace(/^\/+/, '')
  return `${base}/storage/v1/object/public/${BUCKET}/${clean}`
}

export { BUCKET as VEHICLE_IMAGES_BUCKET }
