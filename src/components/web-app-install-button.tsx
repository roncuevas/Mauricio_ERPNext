import { useSyncExternalStore, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, SquareArrowUp } from 'lucide-react'
import { Button } from './ui'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'
import { getWebAppInstallSnapshot, promptWebAppInstall, subscribeWebAppInstall } from '../lib/web-app-install'

function getInstallPlatform() {
  if (typeof navigator === 'undefined') return null
  const userAgent = navigator.userAgent
  const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (isAppleMobile) return 'ios'
  return /Android/i.test(userAgent) ? 'android' : null
}

export function WebAppInstallButton() {
  const { t } = useTranslation()
  const platform = getInstallPlatform()
  const install = useSyncExternalStore(subscribeWebAppInstall, getWebAppInstallSnapshot, getWebAppInstallSnapshot)
  const [helpOpen, setHelpOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!platform || install.installed) return null

  async function handleInstall() {
    if (platform === 'ios' || !install.available) {
      setHelpOpen(true)
      return
    }
    if (!install.available) return

    setBusy(true)
    try {
      const outcome = await promptWebAppInstall()
      if (outcome !== 'accepted') setHelpOpen(true)
    } catch (error) {
      const cancelled = error !== null && typeof error === 'object' && 'name' in error && error.name === 'AbortError'
      if (!cancelled) setHelpOpen(true)
    } finally {
      setBusy(false)
    }
  }

  const isIos = platform === 'ios'

  return <div className="web-app-install-action">
    <Button type="button" variant="secondary" onClick={() => void handleInstall()} loading={busy}>
      <Download className="h-4 w-4" aria-hidden="true" />
      {t(isIos ? 'home.install.addToHome' : 'home.install.install')}
    </Button>
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(isIos ? 'home.install.ios.title' : 'home.install.android.title')}</DialogTitle>
          <DialogDescription>{t(isIos ? 'home.install.ios.description' : 'home.install.android.description')}</DialogDescription>
        </DialogHeader>
        {isIos ? <ol className="grid list-decimal gap-3 pl-5 text-sm leading-relaxed text-[var(--color-ink)]">
          <li>{t('home.install.ios.step1')}</li>
          <li className="pl-1">
            <span className="mr-2 inline-flex size-7 items-center justify-center rounded-md border border-[var(--color-border)] bg-[var(--color-surface-muted)] align-middle"><SquareArrowUp className="size-4" aria-hidden="true" /></span>
            {t('home.install.ios.step2')}
          </li>
          <li>{t('home.install.ios.step3')}</li>
          <li>{t('home.install.ios.step4')}</li>
        </ol> : <ol className="grid list-decimal gap-3 pl-5 text-sm leading-relaxed text-[var(--color-ink)]">
          <li>{t('home.install.android.step1')}</li>
          <li>{t('home.install.android.step2')}</li>
          <li>{t('home.install.android.step3')}</li>
        </ol>}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => setHelpOpen(false)}>{t('common.close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}
