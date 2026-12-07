import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import path from 'path'
import {
  ensureVehicleImagesBucket,
  getPublicVehicleImageUrl,
  getSupabaseAdmin,
  VEHICLE_IMAGES_BUCKET,
} from '@/lib/supabaseServer'

export const runtime = 'nodejs'

export async function POST(request) {
  try {
    const cookieStore = await cookies()
    const sessionToken = cookieStore.get('admin_session')?.value
    if (!sessionToken) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
    }

    const formData = await request.formData()
    // accept different field names for compatibility: image, video, file
    const file = formData.get('image') || formData.get('video') || formData.get('file')

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'Aucun fichier' }, { status: 400 })
    }

    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9)
    const originalName = file.name || 'upload'
    const ext = path.extname(originalName) || ''
    const safeBase = path
      .basename(originalName, ext)
      .replace(/[^a-zA-Z0-9.\-_]/g, '_')
      .slice(0, 80)
    const filename = `vehicules/vehicule-${uniqueSuffix}-${safeBase || 'file'}${ext}`

    const supabase = getSupabaseAdmin()
    await ensureVehicleImagesBucket(supabase)

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    const { error: uploadError } = await supabase.storage
      .from(VEHICLE_IMAGES_BUCKET)
      .upload(filename, buffer, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      })

    if (uploadError) {
      console.error('Erreur upload Supabase:', uploadError)
      return NextResponse.json(
        { error: 'Erreur lors de l\'upload', details: uploadError.message },
        { status: 500 }
      )
    }

    const publicUrl = getPublicVehicleImageUrl(filename)

    return NextResponse.json({
      success: true,
      url: publicUrl,
      contentType: file.type || null,
    })
  } catch (error) {
    console.error('Erreur upload:', error)
    return NextResponse.json(
      {
        error: 'Erreur lors de l\'upload',
        details: error.message,
      },
      { status: 500 }
    )
  }
}
