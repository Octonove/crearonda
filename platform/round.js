import { doc, serverTimestamp, setDoc } from 'firebase/firestore'

// Cada casilla se actualiza con hora del servidor. Se cuentan fechas UTC distintas.
export async function recordRound(db,gid,uid) {
  const ref = doc(db,'crGroups',gid,'rounds',uid)
  const slot = 'd'+new Date().getUTCDay()
  await setDoc(ref,{uid,last:serverTimestamp(),[slot]:serverTimestamp()},{merge:true})
}
export function activity(round,credits=0,now=Date.now()) {
  const start = new Date(now)
  start.setUTCHours(0,0,0,0)
  const days = new Set()
  for (let i=0;i<7;i++) {
    const when=round?.['d'+i]?.toMillis?.()
    if(when>=start.getTime()-6*86400000) days.add(new Date(when).toISOString().slice(0,10))
  }
  const elapsed=now-(round?.last?.toMillis?.()??0)
  return {roundDays:days.size,confirmed:credits,priority:elapsed<3*86400000&&credits>0}
}
