import { useEffect, useState } from 'react'
import { api, type Masters } from './api'

let cache: Promise<Masters> | null = null
/** Call after an admin edit so the front-desk lists reload from the database (REQ-BSJ-011). */
export function invalidateMasters() { cache = null }
export function useMasters(): Masters | null {
  const [m, setM] = useState<Masters | null>(null)
  useEffect(() => {
    cache ??= api.get<Masters>('/api/masters')
    cache.then(setM).catch(() => { cache = null })
  }, [])
  return m
}

export function useVisit<T>(id: number | null, url: (id: number) => string) {
  const [data, setData] = useState<T | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (id == null) return
    api.get<T>(url(id)).then(setData).catch((e) => setErr(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  return { data, err, setData }
}
