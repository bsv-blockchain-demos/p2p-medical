import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck,
  FileLock2, FileText, Github, KeyRound, LoaderCircle, LockKeyhole, Menu, Monitor, X,
  Play, ShieldCheck, Smartphone, Users, Wallet,
} from 'lucide-react'
import Brand from '@/components/Brand'
import ThemeToggle from '@/components/ThemeToggle'
import { actionError } from '@/components/app/actionError'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/Modal'
import { useWallet } from '@/context/WalletContext'
import { networks } from '@/services/types'
import type { SignInStage } from '@/services/wallet'

const source = 'https://github.com/bsv-blockchain-demos/p2p-medical'
const links = [['#how-it-works', 'How it works'], ['#privacy', 'Privacy'], ['#faq', 'FAQ']]
const steps = [
  {
    icon: Users, title: 'Set up two wallets',
    text: 'Create a fictional doctor profile first. Use a second wallet on the same network to register as the patient.',
    guide: 'The patient searches the directory for the doctor. Both people check the full public key together because anyone can choose the doctor role.',
  },
  {
    icon: FileLock2, title: 'Encrypt and share',
    text: 'Check the doctor’s key and choose a sample. Your wallet encrypts the file and its details before sending.',
    guide: 'Choose the built-in sample PNG, review the destination and confirm the recipient. The doctor can now find the encrypted file in their inbox.',
  },
  {
    icon: ShieldCheck, title: 'Open and review',
    text: 'Open the file with the doctor’s wallet. Both people can check the audit trail for reported views.',
    guide: 'The doctor checks the sender and asks their wallet to decrypt the sample. The app reports the view to the demo server. Views outside the app won’t appear here.',
  },
]

const questions = [
  ['What do I need to try the demo?', 'Use two BRC-100 wallets on the same network, one for each role. Sign in with one at a time, logging out before you switch. You can also preview both roles without a wallet.'],
  ['How do I change networks?', 'Log out, change the network in your wallet and select the matching network on this page. Testnet and Mainnet each have their own profiles, inbox and audit history.'],
  ['Can I use my own files?', 'Use fictional names and synthetic files only. Choose the built-in sample or a JPEG, PNG or PDF up to 10 MiB. Never upload real records, even to test encryption.'],
  ['Does sharing cost anything?', 'Sharing via the demo server is free on both networks. External storage providers may charge a fee. Publishing a proof costs one satoshi plus the wallet fee. These optional payments use test funds on Testnet and real BSV on Mainnet.'],
  ['Is anything published on the blockchain?', 'Sign-in, registration and ordinary sharing stay off-chain. You can opt in to publishing a proof on the selected network. It omits the file, its name and the participants’ identity keys. Transaction timing and wallet activity may still be linkable.'],
  ['What happens when a file expires?', 'The demo server blocks access to its copy after expiry. Downloads can remain on other devices. External providers manage their own retention. Share details and view reports remain in Audit.'],
  ['Does the audit trail show every view?', 'It shows only the views the app successfully reports to the server. Reports can fail, and the recipient can open a downloaded copy elsewhere. The demo cannot verify medical credentials or provide a clinical audit record.'],
]

function HomeHeader() {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <header className="border-b">
      <div className="site-width home-header" onKeyDown={event => {
        if (open && event.key === 'Escape') {
          setOpen(false)
          trigger.current?.focus()
        }
      }} onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}>
        <div className="flex min-h-[70px] flex-wrap items-center justify-between gap-2 sm:min-h-20">
          <Brand />
          <nav aria-label="About the demo" className="wide-nav items-center gap-9 text-[.9375rem] font-semibold text-muted-foreground">
            {links.map(([url, label]) => <a href={url} key={url}>{label}</a>)}
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-3">
            <ThemeToggle />
            <a href={source} rel="noreferrer" target="_blank" aria-label="View source on GitHub (opens in a new tab)"
              className="wide-nav min-h-11 items-center justify-center gap-2 rounded-[10px] border px-4 text-sm font-semibold hover:bg-muted">
              <Github className="h-[18px] w-[18px]" aria-hidden="true" /> GitHub
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <Button aria-label="Menu" aria-expanded={open} aria-controls="about-nav" variant="ghost" size="icon"
              className="compact-nav" ref={trigger} onClick={() => setOpen(!open)}>
              {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            </Button>
          </div>
        </div>
        <nav id="about-nav" hidden={!open} aria-label="Demo sections" className="compact-nav divide-y border-t pb-2 text-sm font-semibold">
          {links.map(([url, label]) => (
            <a className="flex w-full justify-between" href={url} key={url} onClick={() => setOpen(false)}>
              {label}<ChevronRight aria-hidden="true" className="h-4 w-4" />
            </a>
          ))}
          <a href={source} rel="noreferrer" target="_blank" className="w-full justify-between" onClick={() => setOpen(false)}>
            GitHub <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </a>
        </nav>
      </div>
    </header>
  )
}

const signInSteps: Record<SignInStage, string> = {
  finding: 'Looking for a wallet on this device…',
  unlocking: 'Unlock your wallet and approve the connection.',
  checking: 'Checking the wallet network and requesting a sign-in challenge…',
  signing: 'Approve the sign-in signature in your wallet. No payment is required.',
  profile: 'Checking for a saved demo profile…',
}

function Setup({ close }: { close: () => void }) {
  const { network, enabledNetworks } = useWallet()
  return (
    <Modal titleId="setup-title" onDismiss={close}>
      <div className="space-y-5 p-5 sm:p-7">
        <h2 id="setup-title" className="pr-10 text-2xl font-bold">Set up a wallet</h2>
        <p className="hint">
          Choose a BRC-100 wallet and set it to BSV {enabledNetworks.includes(network) ? network : enabledNetworks[0] ?? network}.
          Select the same network in the demo. Sign-in and sharing via the demo server are free.
        </p>
        <div className="divide-y rounded-2xl border">
          {[
            { Icon: Monitor, title: 'BSV Desktop', href: 'https://desktop.bsvb.tech', hint: 'Open the wallet on this computer.' },
            { Icon: Smartphone, title: 'BSV Browser', href: 'https://mobile.bsvb.tech', hint: 'Open a hosted demo inside the wallet browser.' },
          ].map(({ Icon, title, href, hint }) =>
            <a key={title} href={href} rel="noreferrer" target="_blank" className="flex items-center gap-3 p-4 hover:bg-muted">
              <span className="icon-tile"><Icon aria-hidden="true" /></span>
              <span className="flex-1"><strong>{title}</strong><span className="hint block">{hint}</span></span>
              <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="sr-only">Opens in a new tab</span>
            </a>)}
        </div>
        <p className="hint">Use a different wallet identity for each role. When you connect, approve a one-time signature. Always keep your recovery phrase and private keys in your wallet.</p>
        <Button className="w-full" onClick={close}>Back to the demo</Button>
      </div>
    </Modal>
  )
}

function Walkthrough({ close }: { close: () => void }) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  return (
    <Modal titleId="preview-title" onDismiss={close} className="max-w-[34rem]">
      <div className="p-5 sm:p-7">
        <h2 id="preview-title" className="pr-10 text-xl font-bold">Demo preview</h2>
        <p className="hint mb-5 mt-1">Follow a sample share. No wallet or upload needed.</p>
        <div className="grid min-h-48 place-items-center rounded-2xl border border-primary/10 bg-secondary p-4 sm:p-7">
          <div className="w-full max-w-sm rounded-xl border bg-card p-4 shadow-sm">
            {index === 0 ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4 text-primary" /> Select a recipient</div>
                <div className="flex items-center gap-3 rounded-lg border border-primary/40 bg-secondary/50 p-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary font-bold text-primary-foreground">JL</span>
                  <div className="flex-1 text-sm"><strong>Jamie Lee</strong><p className="text-xs text-muted-foreground">Doctor (unverified)</p></div>
                  <CircleCheck className="h-5 w-5 text-primary" />
                </div>
                <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><KeyRound className="h-4 w-4 shrink-0" /> Check the full public key before sending.</p>
              </div>
            ) : index === 1 ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3"><span className="icon-tile"><FileText /></span>
                  <div className="text-sm"><strong>synthetic-sample.png</strong><p className="text-xs text-muted-foreground">To Jamie Lee · 1 week</p></div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t pt-3 text-sm font-medium">
                  <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-4 w-4 text-primary" /> Encrypted</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-300"><Check className="h-4 w-4" /> Saved to inbox</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <h3 className="font-bold">Audit trail</h3>
                {['File shared by Sam', 'View reported by Jamie'].map((line, i) =>
                  <div key={line} className="flex items-center gap-2 text-sm">
                    <CircleCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
                    <span className="flex-1">{line}</span><span className="text-xs text-muted-foreground">10:0{i + 1} am</span>
                  </div>)}
              </div>
            )}
          </div>
        </div>
        <div className="mt-5" aria-live="polite" aria-atomic="true">
          <p className="eyebrow">Step {index + 1} of 3</p>
          <h3 className="mb-2 mt-1 text-2xl font-bold">{step.title}</h3>
          <p className="min-h-[6rem] text-[.9375rem] leading-relaxed text-muted-foreground">{step.guide}</p>
        </div>
        <div className="mt-5 flex justify-between gap-3">
          <Button variant="outline" disabled={!index} onClick={() => setIndex(index - 1)}>Back</Button>
          <Button onClick={() => index === steps.length - 1 ? close() : setIndex(index + 1)}>
            {index === steps.length - 1 ? 'Finish preview' : 'Next step'} <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export default function LandingPage() {
  const { connect, disconnect, connecting, connected, signInStage, error, network, selectNetwork, enabledNetworks } = useWallet()
  const available = enabledNetworks.includes(network)
  const [dialog, setDialog] = useState<'setup' | 'preview'>()
  const navigate = useNavigate()
  const anchor = useRef<HTMLButtonElement>(null)
  const [cancelled, setCancelled] = useState(false)

  useEffect(() => {
    if (cancelled) anchor.current?.focus()
  }, [cancelled])

  async function handleConnect() {
    setCancelled(false)
    if (connected || await connect()) navigate('/app')
  }

  return (
    <div className="home bg-card">
      <HomeHeader />
      <main id="main" tabIndex={-1}>
        <section className="home-hero" aria-labelledby="hero-title">
          <div className="site-width hero-layout">
            <div className="relative z-10">
              <fieldset className="network-picker" disabled={connecting || connected} aria-describedby="network-hint">
                <legend className="sr-only">BSV network</legend>
                {networks.map(option => (
                  <label key={option}>
                    <input type="radio" name="network" value={option} disabled={!enabledNetworks.includes(option)}
                      checked={available && network === option} onChange={() => { selectNetwork(option); setCancelled(false) }} />
                    {option === 'testnet' ? 'Testnet' : 'Mainnet'}
                  </label>
                ))}
              </fieldset>
              <h1 className="hero-title" id="hero-title">Share medical files,<br /><span className="text-primary">wallet to wallet.</span></h1>
              <p className="hero-copy">Use two wallets on the same BSV network to share an encrypted sample as a patient and open it as a doctor.</p>
              <div id="network-hint" role="status" aria-atomic="true" className="mt-4 max-w-md text-sm font-medium">
                {!enabledNetworks.length ? (
                  <p className="hint">Wallet connection is unavailable. You can still preview the demo.</p>
                ) : !available && enabledNetworks.includes('mainnet') ? (
                  <p className="network-warning">Only Mainnet is available here. Select Mainnet to connect. Optional payments use real BSV.</p>
                ) : !available ? (
                  <p className="hint">Choose an available network to connect your wallet.</p>
                ) : network === 'mainnet' ? (
                  <p className="network-warning"><strong>Mainnet uses real BSV.</strong> {connected ? '' : 'Use a mainnet wallet. '}Optional proofs and external storage can cost money.</p>
                ) : (
                  <p className="text-muted-foreground">{connected ? '' : 'Set your wallet to Testnet. '}Only test funds are used.</p>
                )}
              </div>
              <div className="hero-actions">
                <Button size="lg" ref={anchor} onClick={handleConnect} disabled={connecting || !available} aria-busy={connecting} aria-describedby="network-hint">
                  {connecting ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Wallet aria-hidden="true" />}
                  {connecting ? 'Connecting…' : connected ? 'Open demo' : 'Connect wallet'}
                </Button>
                <Button size="lg" variant="outline" disabled={connecting} onClick={() => setDialog('preview')}>
                  <Play aria-hidden="true" className="h-[17px] w-[17px] fill-current" /> Preview demo
                </Button>
              </div>
              {signInStage && (
                <div className="mt-4 flex max-w-md items-center gap-3 rounded-xl border bg-card px-3.5 py-2 text-sm">
                  <p className="flex-1" role="status">{signInSteps[signInStage]}</p>
                  <Button variant="ghost" onClick={() => { disconnect(); setCancelled(true) }}>Cancel</Button>
                </div>
              )}
              {error && <div role="alert" className="error-note mt-4 flex max-w-md gap-2.5">
                <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                {actionError(error, 'Check your wallet permissions and try connecting again.')}
              </div>}
              {cancelled && <p role="status" className="hint mt-4">Connection cancelled. Dismiss any open wallet prompt.</p>}
              <div className="mt-3 flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
                {connected ? <><span>Connected to {network}.</span><button className="min-h-11 font-semibold text-primary hover:underline" onClick={disconnect}>Log out</button></>
                  : <><span>Need a wallet?</span><button className="inline-flex min-h-11 items-center gap-0.5 font-semibold text-primary hover:underline" onClick={() => setDialog('setup')}>View setup guide <ChevronRight aria-hidden="true" className="h-4 w-4" /></button></>}
              </div>
            </div>
            <div className="hero-art" aria-hidden="true">
              <img src="/medical-transfer.svg" width="620" height="510" alt="" />
            </div>
          </div>
        </section>

        <section className="site-width home-steps" id="how-it-works" tabIndex={-1} aria-labelledby="steps-title">
          <h2 className="section-title" id="steps-title">How it works</h2>
          <ol>
            {steps.map(({ icon: Icon, title, text }, index) =>
              <li key={title}>
                <div className="step-art"><Icon aria-hidden="true" strokeWidth={1.85} /><span>{index + 1}</span></div>
                <div><h3>{title}</h3><p>{text}</p></div>
              </li>)}
          </ol>
        </section>

        <section className="border-y bg-background" id="privacy" tabIndex={-1} aria-labelledby="privacy-title">
          <div className="site-width info-columns">
            <div>
              <span className="icon-tile mb-4 border border-primary/10"><LockKeyhole aria-hidden="true" /></span>
              <h2 className="section-title" id="privacy-title">What stays private?</h2>
              <p className="mt-3 max-w-md leading-relaxed text-muted-foreground">Try the whole flow with made-up data. The demo is for learning and does not verify doctors or handle clinical records.</p>
            </div>
            <dl className="space-y-5">
              {[
                ['Your file', 'Your wallet encrypts the contents and filename for the recipient. The demo server stores the encrypted copy by default.'],
                ['Your identity', 'Signed-in users can search for demo doctors by name or public key. The server sees who shares with whom and when.'],
                ['Your choices', 'External storage, notifications and public proofs are optional. Downloaded copies can outlast the requested expiry.'],
              ].map(([heading, copy]) =>
                <div key={heading} className="relative pl-8">
                  <dt className="font-bold"><CircleCheck className="absolute left-0 top-0.5 h-5 w-5 text-primary" aria-hidden="true" />{heading}</dt>
                  <dd className="mt-1 text-[.9375rem] leading-relaxed text-muted-foreground">{copy}</dd>
                </div>)}
            </dl>
          </div>
        </section>

        <section className="site-width info-columns" id="faq" tabIndex={-1} aria-labelledby="faq-title">
          <div>
            <h2 className="section-title" id="faq-title">Frequently asked questions</h2>
            <button className="text-link mt-3 inline-flex min-h-11 items-center gap-2" onClick={() => setDialog('setup')}>
              Wallet setup guide <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="divide-y border-y">
            {questions.map(([question, answer]) =>
              <details key={question} className="group">
                <summary className="flex list-none items-center justify-between gap-4 rounded-sm py-5 font-semibold hover:text-primary">
                  {question}<ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-primary transition-transform group-open:rotate-180" />
                </summary>
                <p className="pb-5 pr-4 text-[.9375rem] leading-relaxed text-muted-foreground">{answer}</p>
              </details>)}
          </div>
        </section>
      </main>
      <footer className="border-t">
        <div className="site-width flex flex-wrap items-center justify-between gap-5 py-6">
          <Brand />
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 text-sm font-semibold text-muted-foreground">
            <a href="#how-it-works">How it works</a><a href="#privacy">Privacy</a><a href="#faq">FAQ</a>
            <a href={source} target="_blank" rel="noreferrer">GitHub <ArrowUpRight aria-hidden="true" className="inline h-4 w-4" /></a>
          </nav>
        </div>
      </footer>
      {dialog === 'setup' && <Setup close={() => setDialog(undefined)} />}
      {dialog === 'preview' && <Walkthrough close={() => setDialog(undefined)} />}
    </div>
  )
}
