// v2: pages are network-first. Cache-first pages mixed files from different
// deploys after an update, which broke navigation until the cache caught up.
const CACHE_NAME = 'my-workouts-v2'
const STATIC_ASSETS = ['/', '/manifest.json']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  )
  self.clients.claim()
})

const store = (request, response) => {
  if (response.ok) {
    const clone = response.clone()
    caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Build assets have content hashes in their names, so a cached copy is never stale
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((r) => store(request, r)))
    )
    return
  }

  // Pages, RSC payloads and everything else: always the current deploy, cache only offline
  event.respondWith(
    fetch(request)
      .then((r) => store(request, r))
      .catch(() => caches.match(request).then((cached) => cached || caches.match('/')))
  )
})
