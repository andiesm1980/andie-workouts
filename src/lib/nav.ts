// Keeps browser history shaped like a stack rooted at home, so going "home" pops
// entries instead of pushing new ones — the phone's Back button on home then exits.

type Router = { push: (href: string) => void; replace: (href: string) => void }

// In-app pages pushed above the home entry in this tab's history, oldest first
let stack: string[] = []

if (typeof window !== 'undefined') {
  // The app has no forward UI, so any popstate is a step back
  window.addEventListener('popstate', () => { stack.pop() })
}

export function pushPage(router: Router, href: string) {
  stack.push(href)
  router.push(href)
}

export function goHome(router: Router) {
  if (stack.length > 0) {
    const steps = stack.length
    stack = []
    window.history.go(-steps)
  } else {
    // Opened directly on a sub-page: make home the only entry
    router.replace('/')
  }
}

/**
 * Leave the current page for `href`: step back if that's the page underneath
 * (e.g. timer opened from the editor), otherwise swap the current entry for it
 * (e.g. timer started from the home screen) so Back still leads home.
 */
export function goBackTo(router: Router, href: string) {
  const below = stack.length >= 2 ? stack[stack.length - 2] : stack.length === 1 ? '/' : null
  if (below === href) {
    window.history.back()
    return
  }
  if (stack.length > 0) stack[stack.length - 1] = href
  router.replace(href)
}
