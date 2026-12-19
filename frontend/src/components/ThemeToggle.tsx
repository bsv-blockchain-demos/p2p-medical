import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Button } from './ui/button'

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'))

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const followSystem = () => {
      try { if (localStorage.getItem('theme')) return } catch { return }
      document.documentElement.classList.toggle('dark', media.matches)
      setDark(media.matches)
    }
    media.addEventListener?.('change', followSystem)
    return () => media.removeEventListener?.('change', followSystem)
  }, [])

  function toggle() {
    document.documentElement.classList.toggle('dark', !dark)
    setDark(!dark)
    try { localStorage.setItem('theme', dark ? 'light' : 'dark') } catch { /* Current tab only. */ }
  }

  const label = 'Switch to ' + (dark ? 'light' : 'dark') + ' mode'
  return (
    <Button type="button" onClick={toggle} size="icon" variant="ghost" aria-label={label} title={label}
      className="rounded-full text-muted-foreground">
      {dark ? <Sun aria-hidden="true" className="h-5 w-5" /> : <Moon aria-hidden="true" className="h-5 w-5" />}
    </Button>
  )
}
