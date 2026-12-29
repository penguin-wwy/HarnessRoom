import { el, h, Fragment, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { errorCode, type EnvironmentReport, type PanelSources } from '../types.js'

interface Props {
  check: NonNullable<PanelSources['checkEnvironment']>
  denied(): void
}

function line(label: string, value: string, state: 'ok' | 'attention' | 'unknown') {
  return el('div', { className: 'sqr-probe-line', key: label, 'data-health': state },
    el('dt', null, label), el('dd', null, value))
}

function Report({ report }: { report: EnvironmentReport }): ReactElement {
  const { dsh, sqlite, commands, daemon } = report
  const label = (key: string) => t('env.' + key)
  const compatible = dsh.nodeCompatible === null ? 'unknown' : dsh.nodeCompatible ? 'ok' : 'attention'
  const account = (login: string) => label(login)
  return el('div', { className: 'sqr-probe-body' },
    el('h3', null, label('host')),
    el('dl', null,
      line('DSH', dsh.version ?? label('unknown'), dsh.version ? 'ok' : 'unknown'),
      line('Node.js', report.node + ' · ' + label(compatible), compatible),
      line('DSH Native', label(dsh.native ? 'registered' : 'unavailable'), dsh.native ? 'ok' : 'attention'),
      line(label('storage'), label(report.storage), 'ok'),
      line('SQLite', sqlite.supported ? sqlite.version ?? label('available') : label('unsupported'),
        sqlite.supported ? 'ok' : 'attention')),
    dsh.nodeCompatible === false ? el('p', { className: 'sqr-probe-warning' }, label('nodeHint')) : null,
    el('h3', null, label('tools')),
    el('dl', null,
      line('Codex App Server', daemon.status === 'available' ? label('connected') + ' · ' + account(daemon.login)
        : label(daemon.status), daemon.status === 'available' && daemon.login !== 'not-logged-in' ? 'ok' : 'attention'),
      ...(['codex', 'kimi', 'mcode', 'agy'] as const).map(product => {
        const check = commands[product]
        if (!check) return null
        const name = { codex: 'Codex CLI', kimi: 'Kimi Code', mcode: 'MiniMax Code', agy: 'Antigravity CLI' }[product]
        const value = check.status === 'available' ? [check.version, account(check.login)].filter(Boolean).join(' · ')
          : label(check.status)
        return line(name, value, check.status !== 'available' || check.login === 'not-logged-in' ? 'attention'
          : check.login === 'unknown' ? 'unknown' : 'ok')
      })),
    daemon.status !== 'available' ? el('p', { className: 'sqr-probe-warning' }, label('daemonHint')) : null,
    el('p', { className: 'sqr-muted' }, label('scope')))
}

/** Query only on a user gesture. Closing the dialog invalidates any outstanding response. */
export function Environment({ check, denied }: Props): ReactElement {
  const ref = hooks.useRef<HTMLDialogElement | null>(null)
  const attempt = hooks.useRef(0)
  const [open, setOpen] = hooks.useState(false)
  const [loading, setLoading] = hooks.useState(false)
  const [error, setError] = hooks.useState(false)
  const [report, setReport] = hooks.useState<EnvironmentReport | null>(null)
  hooks.useEffect(() => () => { attempt.current++ }, [])
  hooks.useEffect(() => {
    const dialog = ref.current
    if (!dialog || !open || dialog.open) return
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open', '')
  }, [open])

  function close() {
    attempt.current++
    const dialog = ref.current
    if (dialog?.open) {
      if (dialog.close) dialog.close()
      else dialog.removeAttribute('open')
    }
    setOpen(false)
    setReport(null)
    setLoading(false)
  }

  async function run() {
    if (loading) return
    setOpen(true)
    const id = ++attempt.current
    setLoading(true)
    setError(false)
    setReport(null)
    try {
      const result = await check()
      if (id === attempt.current) setReport(result.report)
    } catch (cause) {
      if (id !== attempt.current) return
      if (['unauthenticated', 'forbidden'].includes(errorCode(cause) ?? '')) {
        close()
        denied()
      } else setError(true)
    } finally {
      if (id === attempt.current) setLoading(false)
    }
  }

  return h(Fragment, null,
    el('button', { type: 'button', className: 'sqr-ghost-button sqr-probe-open', 'data-action': 'environment',
      'aria-haspopup': 'dialog', onClick: () => { void run() } }, t('env.title')),
    open ? el('dialog', { className: 'sqr-probe', ref, 'aria-label': t('env.title'),
      onCancel: event => { event.preventDefault(); close() } },
      el('div', { className: 'sqr-between' },
        el('h2', { className: 'sqr-probe-title' }, t('env.title')),
        el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'environment-close',
          onClick: close }, t('permission.close'))),
      loading ? el('p', { role: 'status' }, t('env.checking')) : null,
      error ? el('p', { role: 'alert' }, t('env.error')) : null,
      report ? h(Report, { report }) : null,
      el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'environment-refresh',
        disabled: loading, onClick: () => { void run() } }, t('env.refresh'))) : null)
}
