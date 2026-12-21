// Solo enlaces de perfiles. Los enlaces a vídeos, búsquedas y publicaciones no identifican una cuenta.
const instagramReserved=new Set(['p','reels','reel','explore','stories','direct','accounts','tv','about'])

function extractAccount(site,value) {
  const raw=value.trim().normalize('NFC')
  if (!raw.includes('/')) return raw
  const url=new URL(/^https?:\/\//i.test(raw) ? raw : 'https://'+raw)
  if (url.port || url.username || url.password) return ''
  const host=url.hostname.toLowerCase().replace(/^www\./,'')
  const parts=url.pathname.replace(/^\//,'').replace(/\/$/,'').split('/').map(decodeURIComponent)
  if (site==='instagram' && host==='instagram.com' && parts.length===1) return parts[0]
  if (site==='youtube' && ['youtube.com','m.youtube.com'].includes(host)) {
    if (parts.length===1 && parts[0].startsWith('@')) return parts[0]
    if (parts.length===2 && parts[0]==='channel' && /^UC[\w-]{22}$/.test(parts[1])) return parts[1]
  }
  return ''
}

export function accountHandle(site,value) {
  let handle
  try { handle=extractAccount(site,value).replace(/^@/,'') }
  catch { return null }
  if (site==='instagram') {
    handle=handle.toLowerCase()
    return /^[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?$/.test(handle) &&
      !handle.includes('..') && !instagramReserved.has(handle) ? handle : null
  }
  if (site!=='youtube') return null
  if (/^UC[\w-]{22}$/.test(handle)) return handle
  return /^[\p{L}\p{N}\p{M}._-]{3,30}$/u.test(handle) && !/^[._-]|[._-]$/u.test(handle) ? handle : null
}

export function profileUrl(site,value) {
  const handle=value && accountHandle(site,value)
  if (!handle) return null
  if (site==='instagram') return 'https://www.instagram.com/'+handle+'/'
  const path=/^UC[\w-]{22}$/.test(handle) ? 'channel/' : '@'
  return 'https://www.youtube.com/'+path+encodeURIComponent(handle)
}
