type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type WebAppInstallSnapshot = {
  available: boolean
  installed: boolean
}

type InstallableNavigator = Navigator & {
  install?: () => Promise<void>
  standalone?: boolean
}

let snapshot: WebAppInstallSnapshot = { available: false, installed: false }
let deferredPrompt: BeforeInstallPromptEvent | null = null
let initialized = false
const listeners = new Set<() => void>()

function isInstalled() {
  const appNavigator = navigator as InstallableNavigator
  return appNavigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true
}

function updateSnapshot(next: WebAppInstallSnapshot) {
  if (next.available === snapshot.available && next.installed === snapshot.installed) return
  snapshot = next
  listeners.forEach((listener) => listener())
}

export function initializeWebAppInstall() {
  if (initialized || typeof window === 'undefined' || typeof navigator === 'undefined') return
  initialized = true
  const appNavigator = navigator as InstallableNavigator
  updateSnapshot({ available: typeof appNavigator.install === 'function', installed: isInstalled() })

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    updateSnapshot({ ...snapshot, available: true })
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    updateSnapshot({ available: false, installed: true })
  })

  window.matchMedia?.('(display-mode: standalone)').addEventListener('change', (event) => {
    if (event.matches) updateSnapshot({ available: false, installed: true })
  })
}

export function subscribeWebAppInstall(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getWebAppInstallSnapshot() {
  return snapshot
}

export async function promptWebAppInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const appNavigator = navigator as InstallableNavigator
  if (typeof appNavigator.install === 'function') {
    await appNavigator.install.call(navigator)
    updateSnapshot({ available: false, installed: true })
    return 'accepted'
  }

  const prompt = deferredPrompt
  if (!prompt) return 'unavailable'
  deferredPrompt = null
  updateSnapshot({ ...snapshot, available: false })
  await prompt.prompt()
  const { outcome } = await prompt.userChoice
  if (outcome === 'accepted') updateSnapshot({ available: false, installed: true })
  return outcome
}
