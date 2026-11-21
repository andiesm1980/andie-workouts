// Keeps browser history shaped like a stack rooted at home, so going "home" pops
// entries instead of pushing new ones — the phone's Back button on home then exits.

type Router = { push: (href: string) => void; replace: (href: string) => void }

// How many in-app pushes sit above the home entry in this tab's history
let depth = 0

if (typeof window !== 'undefined') {
  // The app has no forward UI, so any popstate is a step back
  window.addEventListener('popstate', () => { depth = Math.max(0, depth - 1) })
}

export function pushPage(router: Router, href: string) {
  depth++
  router.push(href)
}

export function goHome(router: Router) {
  if (depth > 0) {
    const steps = depth
    depth = 0
    window.history.go(-steps)
  } else {
    // Opened directly on a sub-page: make home the only entry
    router.replace('/')
  }
}
