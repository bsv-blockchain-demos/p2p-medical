import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, ChevronDown, LoaderCircle, Stethoscope, UserRound, Wallet } from 'lucide-react'
import Brand from '@/components/Brand'
import ThemeToggle from '@/components/ThemeToggle'
import { useWallet, type Role } from '@/context/WalletContext'
import { Button } from '@/components/ui/button'
import { CopyValue } from '@/components/ui/CopyValue'
import { Input } from '@/components/ui/input'
import { actionError } from './actionError'

const roles = [
  { value: 'patient', label: 'Patient', description: 'Send a sample file to a demo doctor.', Icon: UserRound },
  { value: 'doctor', label: 'Doctor', description: 'Receive and open encrypted files.', Icon: Stethoscope },
] as const

export default function RegisterProfile() {
  const { identityKey, network, register, registering, disconnect } = useWallet()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('patient')
  const [consent, setConsent] = useState(false)
  const [touched, setTouched] = useState(false)
  const [registrationError, setRegistrationError] = useState<string | null>(null)
  const nameError = name.trim().length < 2 ? 'Enter a fictional name of at least two characters.'
    : /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name) ? 'Remove hidden formatting characters from this name.' : ''
  const canSubmit = !nameError && consent && !registering

  async function handleRegister() {
    if (!canSubmit) return
    setRegistrationError(null)
    try {
      await register(name.trim(), role)
      navigate('/app', { replace: true })
    } catch (err) {
      setRegistrationError(actionError(err, 'Could not save your profile. Check your connection and retry.'))
    }
  }

  return (
    <>
      <header className="border-b bg-card">
        <div className="app-width registration-header flex min-h-[76px] flex-wrap items-center justify-between gap-2">
          <Brand compact />
          <div className="flex max-w-full flex-wrap items-center gap-1 sm:gap-3">
            <ThemeToggle />
            <Button type="button" variant="outline" disabled={registering} onClick={disconnect}>Disconnect wallet</Button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="app-width grid items-start gap-6 py-8 sm:py-12 lg:grid-cols-[.8fr_1.2fr] lg:gap-16 lg:py-20">
        <div className="space-y-5 lg:pt-5">
          <div>
            <p className="eyebrow mb-3">Wallet connected · BSV {network}</p>
            <h1 className="page-heading lg:text-[2.625rem] lg:leading-[1.15]">Create your demo profile</h1>
            <p className="page-subtitle mt-4">Use a different {network} wallet for each role. If you’re trying both, set up the doctor first so the patient can find them.</p>
          </div>
          <details className="group rounded-2xl border bg-card px-4">
            <summary className="flex min-h-14 list-none items-center gap-2.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              <Wallet className="h-5 w-5 text-primary" aria-hidden="true" /> {network === 'mainnet' ? 'Mainnet' : 'Testnet'} identity key
              <ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <CopyValue label="identity key" value={identityKey!} className="mb-4" />
          </details>
        </div>
        <form className="panel space-y-6 sm:p-8" onSubmit={event => { event.preventDefault(); void handleRegister() }}>
          <div>
            <label className="mb-2 block font-bold" htmlFor="alias">Demo display name</label>
            <Input id="alias" minLength={2} maxLength={80} autoComplete="off" required disabled={registering}
              placeholder="e.g. Sam Taylor" value={name} aria-describedby="name-help" aria-invalid={touched && !!nameError}
              onBlur={() => setTouched(true)} onChange={e => { setName(e.target.value); setConsent(false); setRegistrationError(null) }} />
            <p id="name-help" aria-live="polite" className={touched && nameError ? 'mt-2 text-sm text-destructive' : 'hint mt-2'}>
              {touched && nameError ? nameError : 'Choose a fictional name with 2 to 80 characters.'}
            </p>
          </div>
          <fieldset disabled={registering}>
            <legend className="mb-3 font-bold">Choose your role</legend>
            <div className="grid gap-3 min-[460px]:grid-cols-2">
              {roles.map(({ value, Icon, label, description }) => (
                <label key={value} className="relative cursor-pointer rounded-xl border border-input p-4 transition-colors hover:border-primary/70 has-[:checked]:border-primary has-[:checked]:bg-secondary/70 has-[:checked]:ring-1 has-[:checked]:ring-primary">
                  <input type="radio" name="role" value={value} checked={value === role} className="absolute right-4 top-4"
                    onChange={() => { setRole(value); setConsent(false); setRegistrationError(null) }} />
                  <Icon aria-hidden="true" className="mb-3 h-6 w-6 text-primary" />
                  <strong>{label}</strong><span className="hint mt-1 block">{description}</span>
                </label>
              ))}
            </div>
            <p className="hint mt-3">Roles are self-declared. The demo does not verify medical credentials.</p>
          </fieldset>
          <label className="check-label">
            <input type="checkbox" required checked={consent} disabled={registering} onChange={e => setConsent(e.target.checked)} />
            <span>I’m using a fictional name. {role === 'doctor'
              ? 'Signed-in users may find my name, role and public key in the demo directory.'
              : 'Recipients can see my display name and public wallet key.'}</span>
          </label>
          {registrationError && <p role="alert" className="error-note">{registrationError}</p>}
          <div>
            <Button type="submit" disabled={!canSubmit} aria-busy={registering} className="w-full">
              {registering ? <><LoaderCircle className="animate-spin" aria-hidden="true" /> Saving profile…</> : <>Create demo profile <ArrowRight aria-hidden="true" /></>}
            </Button>
            <p className="hint mt-3 text-center">Stored on the demo server. No public transaction.</p>
          </div>
        </form>
      </main>
    </>
  )
}
