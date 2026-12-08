import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getSupabaseAdmin } from '@/lib/supabaseServer'
import backup from '@/data/vehicules-backup-2026-12-07.json'

export const runtime = 'nodejs'
export const maxDuration = 60

// Jeton ponctuel pour restauration depuis l'agent (à retirer après usage).
const BOOTSTRAP_RESTORE_TOKEN = 'RlvdDJhQyTjNgEKK1Rti2WqwLf-krSABmXH722vO9pI'

async function assertCanRestore(request) {
  const cookieStore = await cookies()
  if (cookieStore.get('admin_session')?.value) return true

  const headerToken =
    request.headers.get('x-restore-token') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (headerToken && headerToken === BOOTSTRAP_RESTORE_TOKEN) return true

  return false
}

function sanitizeVehicle(row) {
  const validStatuses = ['disponible', 'vendu', 'reserve']
  const payload = {
    id: row.id,
    marque: row.marque,
    modele: row.modele,
    annee: Number(row.annee),
    prix: Number(row.prix),
    kilometrage: Number(row.kilometrage),
    carburant: row.carburant,
    transmission: row.transmission,
    couleur: row.couleur ?? null,
    description: row.description ?? null,
    statut: validStatuses.includes(row.statut) ? row.statut : 'disponible',
    images: Array.isArray(row.images) ? row.images : [],
    videos: Array.isArray(row.videos) ? row.videos : [],
    is_featured: Boolean(row.is_featured),
  }

  if (row.created_at) payload.created_at = row.created_at
  if (row.updated_at) payload.updated_at = row.updated_at

  return payload
}

export async function GET(request) {
  try {
    if (!(await assertCanRestore(request))) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    if (!Array.isArray(backup)) {
      return NextResponse.json({ error: 'Sauvegarde invalide' }, { status: 500 })
    }

    const supabase = getSupabaseAdmin()
    const { data: existing, error } = await supabase.from('vehicules').select('id')
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const existingIds = new Set((existing || []).map((v) => v.id))
    const missing = backup.filter((v) => v?.id && !existingIds.has(v.id))

    return NextResponse.json({
      backupCount: backup.length,
      currentCount: existingIds.size,
      missingCount: missing.length,
      missingPreview: missing.slice(0, 20).map((v) => ({
        id: v.id,
        marque: v.marque,
        modele: v.modele,
        annee: v.annee,
        prix: v.prix,
        statut: v.statut,
      })),
    })
  } catch (error) {
    console.error('Erreur preview restauration:', error)
    return NextResponse.json(
      { error: 'Erreur serveur', details: error.message },
      { status: 500 }
    )
  }
}

export async function POST(request) {
  try {
    if (!(await assertCanRestore(request))) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    if (!Array.isArray(backup) || backup.length === 0) {
      return NextResponse.json({ error: 'Sauvegarde introuvable ou vide' }, { status: 404 })
    }

    const supabase = getSupabaseAdmin()
    const { data: existing, error: existingError } = await supabase
      .from('vehicules')
      .select('id')
    if (existingError) {
      return NextResponse.json({ error: existingError.message }, { status: 400 })
    }

    const existingIds = new Set((existing || []).map((v) => v.id))
    const toInsert = backup
      .filter((v) => v?.id && !existingIds.has(v.id))
      .map(sanitizeVehicle)

    if (toInsert.length === 0) {
      return NextResponse.json({
        success: true,
        restored: 0,
        skipped: backup.length,
        message: 'Aucun véhicule manquant à restaurer.',
      })
    }

    const chunkSize = 20
    let restored = 0
    const failures = []

    for (let i = 0; i < toInsert.length; i += chunkSize) {
      const chunk = toInsert.slice(i, i + chunkSize)
      const { data, error } = await supabase.from('vehicules').insert(chunk).select('id')
      if (error) {
        for (const row of chunk) {
          const { error: rowError } = await supabase.from('vehicules').insert(row)
          if (rowError) {
            failures.push({ id: row.id, error: rowError.message })
          } else {
            restored += 1
          }
        }
      } else {
        restored += data?.length || chunk.length
      }
    }

    return NextResponse.json({
      success: failures.length === 0,
      restored,
      skipped: backup.length - toInsert.length,
      failed: failures.length,
      failures: failures.slice(0, 10),
      message:
        failures.length === 0
          ? `${restored} véhicule(s) restaurés. Clique ensuite sur « Migrer Blob → Supabase » pour sécuriser les photos.`
          : `${restored} restauré(s), ${failures.length} échec(s).`,
    })
  } catch (error) {
    console.error('Erreur restauration véhicules:', error)
    return NextResponse.json(
      { error: 'Erreur serveur', details: error.message },
      { status: 500 }
    )
  }
}
