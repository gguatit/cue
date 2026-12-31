import type { ReactNode } from 'react'
import { AlertTriangle, Info, ShieldAlert } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type WarningCalloutTone = 'warning' | 'danger' | 'info'

const TONES: Record<WarningCalloutTone, { box: string; Icon: LucideIcon }> = {
  warning: { box: 'border-warning/20 bg-warning/10 text-warning', Icon: AlertTriangle },
  danger: { box: 'border-danger/20 bg-danger/10 text-danger', Icon: ShieldAlert },
  info: { box: 'border-separator/70 bg-surface-2/60 text-ink-2', Icon: Info },
}

export function WarningCallout({
  tone = 'warning',
  title,
  children,
  actions,
  className = '',
}: {
  tone?: WarningCalloutTone
  title: ReactNode
  children?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  const { box, Icon } = TONES[tone]
  return (
    <div
      role="note"
      className={`flex gap-2.5 rounded-[12px] border p-3.5 ${box} ${className}`}
    >
      <Icon size={17} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold">{title}</p>
        {children && (
          <div className="mt-1 text-xs leading-relaxed text-ink-2">{children}</div>
        )}
        {actions && <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  )
}
