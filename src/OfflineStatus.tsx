import { useEffect, useState } from 'react'

type Status = 'loading' | 'ready' | 'unavailable' | 'update'

export function OfflineStatus() {
  const [status, setStatus] = useState<Status>('loading')
  useEffect(() => {
    if (!import.meta.env.PROD) return
    if (!('serviceWorker' in navigator)) { setStatus('unavailable'); return }
    const workers = navigator.serviceWorker
    let stopped = false
    let registration: ServiceWorkerRegistration | undefined
    const check = () => {
      if (!stopped && workers.controller) setStatus(registration?.waiting ? 'update' : 'ready')
    }
    workers.addEventListener('controllerchange', check)
    // An offline reload can have an active controller even if the update check fails.
    check()
    workers.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' }).then(reg => {
      registration = reg
      if (stopped) return
      const installing = reg.installing
      installing?.addEventListener('statechange', () => {
        if (stopped) return
        if (installing.state === 'redundant' && !workers.controller) setStatus('unavailable')
        else check()
      })
      check()
    }).catch(() => { if (!stopped && !workers.controller) setStatus('unavailable') })
    return () => {
      stopped = true
      workers.removeEventListener('controllerchange', check)
    }
  }, [])
  if (!import.meta.env.PROD) return null
  return <small data-offline-ready={status === 'ready' || status === 'update'} role="status">
    {{ ready: 'Offline replay ready', loading: 'Saving replay for offline use…', unavailable: 'Offline replay unavailable',
      update: 'Offline replay ready · close all Meltline tabs to update' }[status]}
  </small>
}
