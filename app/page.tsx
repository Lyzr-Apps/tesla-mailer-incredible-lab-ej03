'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { getSchedule, getScheduleLogs, pauseSchedule, resumeSchedule, cronToHuman, useScheduler, updateScheduleMessage, triggerScheduleNow } from '@/lib/scheduler'
import type { Schedule, ExecutionLog } from '@/lib/scheduler'
import parseLLMJson from '@/lib/jsonParser'
import { HiOutlineCog6Tooth, HiOutlineBolt, HiOutlineClock, HiOutlineEnvelope, HiOutlineChevronDown, HiOutlineChevronUp, HiOutlineXMark, HiOutlineArrowPath, HiOutlineCheck, HiOutlineExclamationTriangle, HiOutlinePlay, HiOutlinePause, HiOutlineArrowTrendingUp, HiOutlineArrowTrendingDown, HiMiniMinus } from 'react-icons/hi2'
import { SiTesla } from 'react-icons/si'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const MANAGER_AGENT_ID = '699da252811b7d800ed5f03d'
const INITIAL_SCHEDULE_ID = '699da258399dfadeac390d9c'
const RESEARCH_AGENT_ID = '699da231c9d1ec5e71789851'
const EMAIL_AGENT_ID = '699da2411581246eff69d2bc'

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------
const THEME_VARS: React.CSSProperties & Record<string, string> = {
  '--background': '0 0% 99%',
  '--foreground': '30 5% 15%',
  '--card': '0 0% 100%',
  '--card-foreground': '30 5% 15%',
  '--primary': '40 30% 45%',
  '--primary-foreground': '0 0% 100%',
  '--secondary': '30 10% 95%',
  '--accent': '40 40% 50%',
  '--muted': '30 8% 92%',
  '--muted-foreground': '30 5% 50%',
  '--border': '30 10% 88%',
  '--destructive': '0 50% 45%',
  '--ring': '40 30% 45%',
} as React.CSSProperties

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------
interface AnalysisEntry {
  id: string
  timestamp: string
  current_price: string
  price_change: string
  trading_volume: string
  trend_direction: string
  analysis_summary: string[]
  email_status: string
  recipient_email: string
  error: string
}

interface StatusMessage {
  type: 'success' | 'error' | 'info'
  text: string
}

// ---------------------------------------------------------------------------
// ErrorBoundary
// ---------------------------------------------------------------------------
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(0 0% 99%)', color: 'hsl(30 5% 15%)' }}>
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-medium mb-2 font-serif tracking-wider">Something went wrong</h2>
            <p className="text-sm mb-4" style={{ color: 'hsl(30 5% 50%)' }}>{this.state.error}</p>
            <button onClick={() => this.setState({ hasError: false, error: '' })} className="px-6 py-2 text-sm rounded-none text-white" style={{ background: 'hsl(40 30% 45%)' }}>
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------------------------------------------------------------------------
// Markdown renderer
// ---------------------------------------------------------------------------
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-medium">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-medium text-sm mt-3 mb-1 font-serif tracking-wider">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-medium text-base mt-3 mb-1 font-serif tracking-wider">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-medium text-lg mt-4 mb-2 font-serif tracking-wider">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm font-light leading-relaxed tracking-wider">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm font-light leading-relaxed tracking-wider">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm font-light leading-relaxed tracking-wider">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------
const SAMPLE_ANALYSES: AnalysisEntry[] = [
  {
    id: 'sample-1',
    timestamp: '2025-02-24T14:30:00Z',
    current_price: '$248.52',
    price_change: '+3.27%',
    trading_volume: '78.4M',
    trend_direction: 'bullish',
    analysis_summary: [
      'Tesla stock surged following stronger-than-expected Q4 delivery numbers, beating analyst consensus by 12%.',
      'Technical indicators show a breakout above the 50-day moving average with increasing volume, suggesting sustained upward momentum.',
      'Analyst upgrades from Goldman Sachs and Morgan Stanley have lifted the median price target to $275, providing additional tailwinds.'
    ],
    email_status: 'sent',
    recipient_email: 'investor@example.com',
    error: ''
  },
  {
    id: 'sample-2',
    timestamp: '2025-02-24T14:20:00Z',
    current_price: '$245.25',
    price_change: '+1.85%',
    trading_volume: '65.2M',
    trend_direction: 'bullish',
    analysis_summary: [
      'TSLA opened higher following positive sentiment around the upcoming Robotaxi unveiling event.',
      'Options flow analysis reveals significant call buying at the $260 strike for next month expiry, indicating institutional bullishness.'
    ],
    email_status: 'sent',
    recipient_email: 'investor@example.com',
    error: ''
  },
  {
    id: 'sample-3',
    timestamp: '2025-02-24T14:10:00Z',
    current_price: '$240.90',
    price_change: '-0.45%',
    trading_volume: '52.1M',
    trend_direction: 'neutral',
    analysis_summary: [
      'Tesla stock consolidating near key support at $240 after a week of volatile trading driven by mixed macro signals.',
      'RSI sitting at 48, indicating neither overbought nor oversold conditions.',
      'Market awaiting clarity on tariff policy impact on EV supply chain costs.'
    ],
    email_status: 'sent',
    recipient_email: 'investor@example.com',
    error: ''
  }
]

const SAMPLE_LOGS: ExecutionLog[] = [
  {
    id: 'log-1', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's1',
    executed_at: '2025-02-24T14:30:00Z', attempt: 1, max_attempts: 3, success: true,
    payload_message: 'Run the Tesla stock analysis pipeline.', response_status: 200,
    response_output: '{"analysis_summary":["Tesla up 3.27%"],"current_price":"$248.52"}', error_message: null
  },
  {
    id: 'log-2', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's2',
    executed_at: '2025-02-24T14:20:00Z', attempt: 1, max_attempts: 3, success: true,
    payload_message: 'Run the Tesla stock analysis pipeline.', response_status: 200,
    response_output: '{"analysis_summary":["TSLA bullish on robotaxi"],"current_price":"$245.25"}', error_message: null
  },
  {
    id: 'log-3', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's3',
    executed_at: '2025-02-24T14:10:00Z', attempt: 1, max_attempts: 3, success: false,
    payload_message: 'Run the Tesla stock analysis pipeline.', response_status: 500,
    response_output: '', error_message: 'Timeout waiting for agent response'
  },
  {
    id: 'log-4', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's4',
    executed_at: '2025-02-24T14:00:00Z', attempt: 1, max_attempts: 3, success: true,
    payload_message: 'Run the Tesla stock analysis pipeline.', response_status: 200,
    response_output: '{"analysis_summary":["TSLA neutral at $240"],"current_price":"$240.90"}', error_message: null
  }
]

// ---------------------------------------------------------------------------
// Toggle Switch component
// ---------------------------------------------------------------------------
function ToggleSwitch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-offset-1 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      style={{
        background: checked ? 'hsl(40 30% 45%)' : 'hsl(30 8% 82%)',
        borderRadius: 0,
      }}
    >
      <span
        className="inline-block h-4 w-4 transform transition-transform duration-200"
        style={{
          background: 'white',
          borderRadius: 0,
          transform: checked ? 'translateX(22px)' : 'translateX(4px)',
        }}
      />
    </button>
  )
}

// ---------------------------------------------------------------------------
// StatusBadge
// ---------------------------------------------------------------------------
function StatusBadge({ active }: { active: boolean }) {
  if (active) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-normal tracking-widest uppercase border" style={{ background: 'hsl(142 40% 96%)', color: 'hsl(142 50% 30%)', borderColor: 'hsl(142 30% 80%)', borderRadius: 0 }}>
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(142 50% 40%)' }} />
        Active
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-normal tracking-widest uppercase border" style={{ background: 'hsl(30 8% 92%)', color: 'hsl(30 5% 50%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(30 5% 50%)' }} />
      Paused
    </span>
  )
}

// ---------------------------------------------------------------------------
// TrendIcon
// ---------------------------------------------------------------------------
function TrendIcon({ direction }: { direction: string }) {
  const d = (direction ?? '').toLowerCase()
  if (d.includes('bull') || d.includes('up')) {
    return <HiOutlineArrowTrendingUp className="w-5 h-5" style={{ color: 'hsl(142 50% 35%)' }} />
  }
  if (d.includes('bear') || d.includes('down')) {
    return <HiOutlineArrowTrendingDown className="w-5 h-5" style={{ color: 'hsl(0 50% 45%)' }} />
  }
  return <HiMiniMinus className="w-5 h-5" style={{ color: 'hsl(30 5% 50%)' }} />
}

// ---------------------------------------------------------------------------
// TrendBadge
// ---------------------------------------------------------------------------
function TrendBadge({ direction }: { direction: string }) {
  const d = (direction ?? '').toLowerCase()
  let bg = 'hsl(30 8% 92%)'
  let color = 'hsl(30 5% 50%)'
  let borderColor = 'hsl(30 10% 88%)'
  let label = direction || 'Neutral'

  if (d.includes('bull') || d.includes('up')) {
    bg = 'hsl(142 40% 96%)'
    color = 'hsl(142 50% 30%)'
    borderColor = 'hsl(142 30% 80%)'
    label = 'Bullish'
  } else if (d.includes('bear') || d.includes('down')) {
    bg = 'hsl(0 40% 96%)'
    color = 'hsl(0 50% 40%)'
    borderColor = 'hsl(0 30% 85%)'
    label = 'Bearish'
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs tracking-widest uppercase border" style={{ background: bg, color, borderColor, borderRadius: 0 }}>
      <TrendIcon direction={direction} />
      {label}
    </span>
  )
}

// ---------------------------------------------------------------------------
// EmailStatusBadge
// ---------------------------------------------------------------------------
function EmailStatusBadge({ status }: { status: string }) {
  const s = (status ?? '').toLowerCase()
  if (s === 'sent' || s === 'success' || s === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs tracking-widest uppercase border" style={{ background: 'hsl(142 40% 96%)', color: 'hsl(142 50% 30%)', borderColor: 'hsl(142 30% 80%)', borderRadius: 0 }}>
        <HiOutlineCheck className="w-3 h-3" />
        Sent
      </span>
    )
  }
  if (s === 'failed' || s === 'error') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs tracking-widest uppercase border" style={{ background: 'hsl(0 40% 96%)', color: 'hsl(0 50% 40%)', borderColor: 'hsl(0 30% 85%)', borderRadius: 0 }}>
        <HiOutlineExclamationTriangle className="w-3 h-3" />
        Failed
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs tracking-widest uppercase border" style={{ background: 'hsl(30 8% 92%)', color: 'hsl(30 5% 50%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
      <HiOutlineEnvelope className="w-3 h-3" />
      {status || 'Unknown'}
    </span>
  )
}

// ---------------------------------------------------------------------------
// InlineStatus
// ---------------------------------------------------------------------------
function InlineStatus({ message, onDismiss }: { message: StatusMessage | null; onDismiss: () => void }) {
  if (!message) return null
  let bg = 'hsl(30 10% 95%)'
  let color = 'hsl(30 5% 15%)'
  let borderColor = 'hsl(30 10% 88%)'
  let IconComp = HiOutlineBolt

  if (message.type === 'success') {
    bg = 'hsl(142 40% 96%)'
    color = 'hsl(142 50% 30%)'
    borderColor = 'hsl(142 30% 80%)'
    IconComp = HiOutlineCheck
  } else if (message.type === 'error') {
    bg = 'hsl(0 40% 96%)'
    color = 'hsl(0 50% 40%)'
    borderColor = 'hsl(0 30% 85%)'
    IconComp = HiOutlineExclamationTriangle
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3 text-sm border" style={{ background: bg, color, borderColor, borderRadius: 0 }}>
      <IconComp className="w-4 h-4 flex-shrink-0" />
      <span className="flex-1 font-light tracking-wider">{message.text}</span>
      <button onClick={onDismiss} className="flex-shrink-0 opacity-60 hover:opacity-100 transition-opacity">
        <HiOutlineXMark className="w-4 h-4" />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Spinner
// ---------------------------------------------------------------------------
function Spinner({ size = 'w-5 h-5' }: { size?: string }) {
  return (
    <svg className={`${size} animate-spin`} style={{ color: 'hsl(40 30% 45%)' }} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}

// ---------------------------------------------------------------------------
// AnalysisCard
// ---------------------------------------------------------------------------
function AnalysisCard({ entry, expanded, onToggle }: { entry: AnalysisEntry; expanded: boolean; onToggle: () => void }) {
  const formattedTime = (() => {
    try {
      return new Date(entry.timestamp).toLocaleString('en-US', {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
      })
    } catch {
      return entry.timestamp || 'N/A'
    }
  })()

  const priceChangeValue = entry.price_change ?? ''
  const isPositive = priceChangeValue.includes('+')
  const isNegative = priceChangeValue.includes('-')

  return (
    <div className="border transition-all duration-200" style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
      <button onClick={onToggle} className="w-full text-left p-6 focus:outline-none">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <HiOutlineClock className="w-4 h-4" style={{ color: 'hsl(30 5% 50%)' }} />
            <span className="text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>{formattedTime}</span>
          </div>
          <div className="flex items-center gap-3">
            <EmailStatusBadge status={entry.email_status} />
            <TrendBadge direction={entry.trend_direction} />
            {expanded ? <HiOutlineChevronUp className="w-4 h-4" style={{ color: 'hsl(30 5% 50%)' }} /> : <HiOutlineChevronDown className="w-4 h-4" style={{ color: 'hsl(30 5% 50%)' }} />}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6">
          <div>
            <div className="text-xs tracking-widest uppercase mb-1" style={{ color: 'hsl(30 5% 50%)' }}>Price</div>
            <div className="text-xl font-serif font-medium tracking-wide" style={{ color: 'hsl(30 5% 15%)' }}>{entry.current_price || 'N/A'}</div>
          </div>
          <div>
            <div className="text-xs tracking-widest uppercase mb-1" style={{ color: 'hsl(30 5% 50%)' }}>Change</div>
            <div className="text-xl font-serif font-medium tracking-wide" style={{ color: isPositive ? 'hsl(142 50% 35%)' : isNegative ? 'hsl(0 50% 45%)' : 'hsl(30 5% 15%)' }}>
              {entry.price_change || 'N/A'}
            </div>
          </div>
          <div>
            <div className="text-xs tracking-widest uppercase mb-1" style={{ color: 'hsl(30 5% 50%)' }}>Volume</div>
            <div className="text-xl font-serif font-medium tracking-wide" style={{ color: 'hsl(30 5% 15%)' }}>{entry.trading_volume || 'N/A'}</div>
          </div>
        </div>

        {!expanded && Array.isArray(entry.analysis_summary) && entry.analysis_summary.length > 0 && (
          <p className="mt-4 text-sm font-light leading-relaxed tracking-wider truncate" style={{ color: 'hsl(30 5% 35%)' }}>
            {entry.analysis_summary[0]}
          </p>
        )}
      </button>

      {expanded && (
        <div className="px-6 pb-6 border-t" style={{ borderColor: 'hsl(30 10% 92%)' }}>
          <div className="pt-5">
            <div className="text-xs tracking-widest uppercase mb-3" style={{ color: 'hsl(30 5% 50%)' }}>Analysis Summary</div>
            {Array.isArray(entry.analysis_summary) && entry.analysis_summary.length > 0 ? (
              <ul className="space-y-3">
                {entry.analysis_summary.map((bullet, idx) => (
                  <li key={idx} className="flex gap-3 text-sm font-light leading-relaxed tracking-wider" style={{ color: 'hsl(30 5% 25%)' }}>
                    <span className="flex-shrink-0 mt-1.5 w-1.5 h-1.5" style={{ background: 'hsl(40 30% 45%)' }} />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm font-light tracking-wider" style={{ color: 'hsl(30 5% 50%)' }}>No summary available.</p>
            )}
          </div>

          {entry.recipient_email && (
            <div className="mt-4 pt-4 border-t flex items-center gap-2 text-xs tracking-wider" style={{ borderColor: 'hsl(30 10% 92%)', color: 'hsl(30 5% 50%)' }}>
              <HiOutlineEnvelope className="w-3.5 h-3.5" />
              <span>Delivered to {entry.recipient_email}</span>
            </div>
          )}

          {entry.error && (
            <div className="mt-3 px-3 py-2 text-xs tracking-wider border" style={{ background: 'hsl(0 40% 96%)', color: 'hsl(0 50% 40%)', borderColor: 'hsl(0 30% 85%)', borderRadius: 0 }}>
              <HiOutlineExclamationTriangle className="w-3.5 h-3.5 inline mr-1.5" />
              {entry.error}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Settings Panel
// ---------------------------------------------------------------------------
function SettingsPanel({
  open,
  onClose,
  emailInput,
  setEmailInput,
  emailSaved,
  onSaveEmail,
  isSavingEmail,
  schedule,
  statusMessage,
  onDismissStatus,
}: {
  open: boolean
  onClose: () => void
  emailInput: string
  setEmailInput: (v: string) => void
  emailSaved: boolean
  onSaveEmail: () => void
  isSavingEmail: boolean
  schedule: Schedule | null
  statusMessage: StatusMessage | null
  onDismissStatus: () => void
}) {
  if (!open) return null

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-40" style={{ background: 'rgba(0,0,0,0.15)', backdropFilter: 'blur(2px)' }} onClick={onClose} />

      {/* Panel */}
      <div className="fixed top-0 right-0 bottom-0 w-full max-w-md z-50 border-l overflow-y-auto" style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)' }}>
        <div className="p-8">
          {/* Header */}
          <div className="flex items-center justify-between mb-10">
            <h2 className="text-lg font-serif font-medium tracking-widest uppercase" style={{ color: 'hsl(30 5% 15%)' }}>Settings</h2>
            <button onClick={onClose} className="p-2 transition-opacity hover:opacity-60" style={{ color: 'hsl(30 5% 50%)' }}>
              <HiOutlineXMark className="w-5 h-5" />
            </button>
          </div>

          {statusMessage && (
            <div className="mb-6">
              <InlineStatus message={statusMessage} onDismiss={onDismissStatus} />
            </div>
          )}

          {/* Email Configuration */}
          <div className="mb-10">
            <div className="flex items-center gap-2 mb-4">
              <HiOutlineEnvelope className="w-4 h-4" style={{ color: 'hsl(40 30% 45%)' }} />
              <h3 className="text-xs tracking-widest uppercase font-normal" style={{ color: 'hsl(30 5% 50%)' }}>Email Configuration</h3>
            </div>
            <p className="text-sm font-light leading-relaxed tracking-wider mb-4" style={{ color: 'hsl(30 5% 40%)' }}>
              Analysis reports will be sent to this email address on every scheduled run.
            </p>
            <div className="flex gap-3">
              <input
                type="email"
                placeholder="you@example.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="flex-1 px-4 py-2.5 text-sm font-light tracking-wider border outline-none transition-colors focus:ring-1"
                style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)', color: 'hsl(30 5% 15%)', borderRadius: 0 }}
              />
              <button
                onClick={onSaveEmail}
                disabled={isSavingEmail || !emailInput.trim()}
                className="px-5 py-2.5 text-sm tracking-widest uppercase border transition-all duration-200 disabled:opacity-40"
                style={{ background: 'hsl(40 30% 45%)', color: 'white', borderColor: 'hsl(40 30% 45%)', borderRadius: 0 }}
              >
                {isSavingEmail ? <Spinner size="w-4 h-4" /> : 'Save'}
              </button>
            </div>
            {emailSaved && (
              <div className="mt-3 flex items-center gap-2 text-xs tracking-wider" style={{ color: 'hsl(142 50% 35%)' }}>
                <HiOutlineCheck className="w-3.5 h-3.5" />
                <span>Email saved and synced with schedule</span>
              </div>
            )}
          </div>

          {/* Schedule Info */}
          <div className="mb-10">
            <div className="flex items-center gap-2 mb-4">
              <HiOutlineClock className="w-4 h-4" style={{ color: 'hsl(40 30% 45%)' }} />
              <h3 className="text-xs tracking-widest uppercase font-normal" style={{ color: 'hsl(30 5% 50%)' }}>Schedule Interval</h3>
            </div>
            <div className="px-4 py-3 border text-sm font-light tracking-wider" style={{ background: 'hsl(30 10% 95%)', borderColor: 'hsl(30 10% 88%)', color: 'hsl(30 5% 25%)', borderRadius: 0 }}>
              {cronToHuman('*/10 * * * *')}
            </div>
          </div>

          {/* Schedule Status */}
          <div className="mb-10">
            <div className="flex items-center gap-2 mb-4">
              <HiOutlineBolt className="w-4 h-4" style={{ color: 'hsl(40 30% 45%)' }} />
              <h3 className="text-xs tracking-widest uppercase font-normal" style={{ color: 'hsl(30 5% 50%)' }}>Schedule Status</h3>
            </div>
            <div className="px-4 py-4 border space-y-3" style={{ background: 'hsl(30 10% 95%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
              <div className="flex items-center justify-between">
                <span className="text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>Status</span>
                <StatusBadge active={schedule?.is_active ?? false} />
              </div>
              {schedule?.next_run_time && (
                <div className="flex items-center justify-between">
                  <span className="text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>Next Run</span>
                  <span className="text-sm font-light tracking-wider" style={{ color: 'hsl(30 5% 25%)' }}>
                    {(() => {
                      try {
                        return new Date(schedule.next_run_time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
                      } catch {
                        return schedule.next_run_time
                      }
                    })()}
                  </span>
                </div>
              )}
              {schedule?.timezone && (
                <div className="flex items-center justify-between">
                  <span className="text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>Timezone</span>
                  <span className="text-sm font-light tracking-wider" style={{ color: 'hsl(30 5% 25%)' }}>{schedule.timezone}</span>
                </div>
              )}
            </div>
          </div>

          {/* Agent Info */}
          <div>
            <div className="flex items-center gap-2 mb-4">
              <HiOutlineCog6Tooth className="w-4 h-4" style={{ color: 'hsl(40 30% 45%)' }} />
              <h3 className="text-xs tracking-widest uppercase font-normal" style={{ color: 'hsl(30 5% 50%)' }}>Agent Pipeline</h3>
            </div>
            <div className="space-y-2">
              {[
                { name: 'Stock Analysis Coordinator', id: MANAGER_AGENT_ID, role: 'Manager -- orchestrates sub-agents' },
                { name: 'Tesla Stock Research Agent', id: RESEARCH_AGENT_ID, role: 'Fetches and analyzes TSLA market data' },
                { name: 'Email Delivery Agent', id: EMAIL_AGENT_ID, role: 'Sends formatted reports via Gmail' },
              ].map((agent) => (
                <div key={agent.id} className="px-4 py-3 border" style={{ background: 'hsl(30 10% 97%)', borderColor: 'hsl(30 10% 90%)', borderRadius: 0 }}>
                  <div className="text-sm font-normal tracking-wider" style={{ color: 'hsl(30 5% 15%)' }}>{agent.name}</div>
                  <div className="text-xs font-light tracking-wider mt-0.5" style={{ color: 'hsl(30 5% 50%)' }}>{agent.role}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------
export default function Page() {
  // State
  const [recipientEmail, setRecipientEmail] = useState('')
  const [emailInput, setEmailInput] = useState('')
  const [emailSaved, setEmailSaved] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [analyses, setAnalyses] = useState<AnalysisEntry[]>([])
  const [isRunning, setIsRunning] = useState(false)
  const [expandedCard, setExpandedCard] = useState<number | null>(null)
  const [executionLogs, setExecutionLogs] = useState<ExecutionLog[]>([])
  const [statusMessage, setStatusMessage] = useState<StatusMessage | null>(null)
  const [settingsStatus, setSettingsStatus] = useState<StatusMessage | null>(null)
  const [isSavingEmail, setIsSavingEmail] = useState(false)
  const [currentScheduleId, setCurrentScheduleId] = useState(INITIAL_SCHEDULE_ID)
  const [sampleMode, setSampleMode] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [logsPage, setLogsPage] = useState(0)
  const [logsTotal, setLogsTotal] = useState(0)
  const [loadingLogs, setLoadingLogs] = useState(false)
  const [isTogglingSchedule, setIsTogglingSchedule] = useState(false)
  const [mounted, setMounted] = useState(false)

  const currentScheduleIdRef = useRef(currentScheduleId)
  currentScheduleIdRef.current = currentScheduleId

  // Scheduler hook
  const { schedules, loading: schedulerLoading, fetchSchedules, toggleSchedule } = useScheduler()

  // Derived: find current schedule from list
  const currentSchedule = schedules.find(s => s.id === currentScheduleId) ?? null

  // Load execution logs
  const loadLogs = useCallback(async (skip = 0) => {
    setLoadingLogs(true)
    try {
      const logsResult = await getScheduleLogs(currentScheduleIdRef.current, { limit: 10, skip })
      if (logsResult.success) {
        if (skip === 0) {
          setExecutionLogs(logsResult.executions)
        } else {
          setExecutionLogs(prev => [...prev, ...logsResult.executions])
        }
        setLogsTotal(logsResult.total)

        // Parse execution logs to populate analyses
        if (skip === 0) {
          const parsed: AnalysisEntry[] = []
          for (const log of logsResult.executions) {
            if (log.success && log.response_output) {
              try {
                const data = parseLLMJson(log.response_output)
                if (data && typeof data === 'object' && !data.error) {
                  parsed.push({
                    id: log.id,
                    timestamp: log.executed_at,
                    current_price: data?.current_price ?? 'N/A',
                    price_change: data?.price_change ?? 'N/A',
                    trading_volume: data?.trading_volume ?? 'N/A',
                    trend_direction: data?.trend_direction ?? 'neutral',
                    analysis_summary: Array.isArray(data?.analysis_summary) ? data.analysis_summary : [],
                    email_status: data?.email_status ?? 'unknown',
                    recipient_email: data?.recipient_email ?? '',
                    error: data?.error ?? '',
                  })
                }
              } catch {
                // Skip unparseable logs
              }
            }
          }
          if (parsed.length > 0) {
            setAnalyses(prev => {
              const existingIds = new Set(prev.map(a => a.id))
              const newEntries = parsed.filter(p => !existingIds.has(p.id))
              return [...prev, ...newEntries]
            })
          }
        }
      }
    } catch {
      // Silent fail
    }
    setLoadingLogs(false)
  }, [])

  // Init on mount
  useEffect(() => {
    setMounted(true)

    // Load email from localStorage
    const savedEmail = localStorage.getItem('stockpulse_email')
    if (savedEmail) {
      setRecipientEmail(savedEmail)
      setEmailInput(savedEmail)
      setEmailSaved(true)
    }

    // Load saved schedule ID
    const savedScheduleId = localStorage.getItem('stockpulse_schedule_id')
    if (savedScheduleId) {
      setCurrentScheduleId(savedScheduleId)
      currentScheduleIdRef.current = savedScheduleId
    }

    // Load schedules and logs
    fetchSchedules()
    loadLogs(0)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Handle manual analysis run
  const handleRunAnalysis = useCallback(async () => {
    if (!emailSaved || !recipientEmail) {
      setStatusMessage({ type: 'error', text: 'Please configure your email in Settings first.' })
      return
    }
    setIsRunning(true)
    setActiveAgentId(MANAGER_AGENT_ID)
    setStatusMessage({ type: 'info', text: 'Running Tesla stock analysis pipeline...' })

    const result = await callAIAgent(
      `Run the Tesla stock analysis pipeline. Fetch latest TSLA data and send email summary to ${recipientEmail}.`,
      MANAGER_AGENT_ID
    )

    if (result.success) {
      const parsed = parseLLMJson(result?.response?.result)
      const entry: AnalysisEntry = {
        id: Date.now().toString(),
        timestamp: parsed?.timestamp || new Date().toISOString(),
        current_price: parsed?.current_price ?? 'N/A',
        price_change: parsed?.price_change ?? 'N/A',
        trading_volume: parsed?.trading_volume ?? 'N/A',
        trend_direction: parsed?.trend_direction ?? 'neutral',
        analysis_summary: Array.isArray(parsed?.analysis_summary) ? parsed.analysis_summary : [],
        email_status: parsed?.email_status ?? 'unknown',
        recipient_email: parsed?.recipient_email ?? recipientEmail,
        error: parsed?.error ?? '',
      }
      setAnalyses(prev => [entry, ...prev])
      setStatusMessage({ type: 'success', text: 'Analysis complete and email sent!' })
    } else {
      setStatusMessage({ type: 'error', text: result?.error ?? 'Analysis failed. Please try again.' })
    }
    setIsRunning(false)
    setActiveAgentId(null)
  }, [emailSaved, recipientEmail])

  // Handle email save
  const handleSaveEmail = useCallback(async () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(emailInput)) {
      setSettingsStatus({ type: 'error', text: 'Please enter a valid email address.' })
      return
    }

    setIsSavingEmail(true)
    setSettingsStatus({ type: 'info', text: 'Updating schedule message...' })

    const newMessage = `Run the Tesla stock analysis pipeline. Fetch latest TSLA data and send email summary to ${emailInput}.`
    const updateResult = await updateScheduleMessage(currentScheduleIdRef.current, newMessage)

    if (updateResult.success) {
      if (updateResult.newScheduleId) {
        setCurrentScheduleId(updateResult.newScheduleId)
        currentScheduleIdRef.current = updateResult.newScheduleId
        localStorage.setItem('stockpulse_schedule_id', updateResult.newScheduleId)
      }
      localStorage.setItem('stockpulse_email', emailInput)
      setRecipientEmail(emailInput)
      setEmailSaved(true)
      setSettingsStatus({ type: 'success', text: 'Email saved and schedule updated.' })
      fetchSchedules()
    } else {
      setSettingsStatus({ type: 'error', text: updateResult?.error ?? 'Failed to update schedule.' })
    }
    setIsSavingEmail(false)
  }, [emailInput, fetchSchedules])

  // Handle schedule toggle
  const handleToggleSchedule = useCallback(async () => {
    if (!emailSaved && !currentSchedule?.is_active) {
      setStatusMessage({ type: 'error', text: 'Configure your email in Settings before activating the schedule.' })
      return
    }

    if (!currentSchedule) {
      setStatusMessage({ type: 'error', text: 'Schedule not loaded yet. Please wait.' })
      return
    }

    setIsTogglingSchedule(true)
    const result = await toggleSchedule(currentSchedule)
    if (result.success) {
      setStatusMessage({
        type: 'success',
        text: currentSchedule.is_active ? 'Schedule paused.' : 'Schedule activated. Analyses will run every 10 minutes.'
      })
    } else {
      setStatusMessage({ type: 'error', text: result?.error ?? 'Failed to toggle schedule.' })
    }
    await fetchSchedules()
    setIsTogglingSchedule(false)
  }, [currentSchedule, emailSaved, fetchSchedules, toggleSchedule])

  // Load more logs
  const handleLoadMoreLogs = useCallback(() => {
    const nextPage = logsPage + 1
    setLogsPage(nextPage)
    loadLogs(nextPage * 10)
  }, [logsPage, loadLogs])

  // Display data
  const displayAnalyses = sampleMode ? SAMPLE_ANALYSES : analyses
  const displayLogs = sampleMode ? SAMPLE_LOGS : executionLogs
  const isScheduleActive = currentSchedule?.is_active ?? false

  if (!mounted) return null

  return (
    <ErrorBoundary>
      <div style={THEME_VARS} className="min-h-screen" >
        <div className="min-h-screen" style={{ background: 'hsl(0 0% 99%)', color: 'hsl(30 5% 15%)' }}>

          {/* Header */}
          <header className="border-b" style={{ borderColor: 'hsl(30 10% 88%)' }}>
            <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <SiTesla className="w-6 h-6" style={{ color: 'hsl(40 30% 45%)' }} />
                <h1 className="text-lg font-serif font-medium tracking-[0.2em] uppercase" style={{ color: 'hsl(30 5% 15%)' }}>
                  StockPulse
                </h1>
              </div>
              <div className="flex items-center gap-5">
                {/* Sample Data Toggle */}
                <div className="flex items-center gap-2.5">
                  <span className="text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>Sample Data</span>
                  <ToggleSwitch checked={sampleMode} onChange={setSampleMode} />
                </div>
                {/* Settings */}
                <button
                  onClick={() => setSettingsOpen(true)}
                  className="p-2 transition-opacity hover:opacity-60"
                  style={{ color: 'hsl(30 5% 40%)' }}
                >
                  <HiOutlineCog6Tooth className="w-5 h-5" />
                </button>
              </div>
            </div>
          </header>

          <main className="max-w-5xl mx-auto px-6 py-8 space-y-8">

            {/* Status message */}
            {statusMessage && (
              <InlineStatus message={statusMessage} onDismiss={() => setStatusMessage(null)} />
            )}

            {/* Scheduler Status Card */}
            <section className="border p-6" style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-3">
                    <HiOutlineBolt className="w-5 h-5" style={{ color: 'hsl(40 30% 45%)' }} />
                    <h2 className="text-sm font-serif font-medium tracking-widest uppercase" style={{ color: 'hsl(30 5% 15%)' }}>
                      Automated Analysis
                    </h2>
                    <StatusBadge active={isScheduleActive} />
                  </div>
                  <div className="flex flex-wrap items-center gap-6 text-sm">
                    <div className="flex items-center gap-2">
                      <HiOutlineClock className="w-4 h-4" style={{ color: 'hsl(30 5% 50%)' }} />
                      <span className="font-light tracking-wider" style={{ color: 'hsl(30 5% 40%)' }}>
                        {cronToHuman('*/10 * * * *')}
                      </span>
                    </div>
                    {currentSchedule?.next_run_time && isScheduleActive && (
                      <div className="flex items-center gap-2">
                        <HiOutlineArrowPath className="w-4 h-4" style={{ color: 'hsl(30 5% 50%)' }} />
                        <span className="font-light tracking-wider" style={{ color: 'hsl(30 5% 40%)' }}>
                          Next: {(() => {
                            try {
                              return new Date(currentSchedule.next_run_time).toLocaleString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
                            } catch {
                              return currentSchedule.next_run_time ?? ''
                            }
                          })()}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <HiOutlineEnvelope className="w-4 h-4" style={{ color: 'hsl(30 5% 50%)' }} />
                      <span className="font-light tracking-wider" style={{ color: 'hsl(30 5% 40%)' }}>
                        {emailSaved ? recipientEmail : 'No email configured'}
                      </span>
                    </div>
                  </div>
                  {!emailSaved && (
                    <div className="mt-3 flex items-center gap-2 text-xs tracking-wider" style={{ color: 'hsl(35 80% 45%)' }}>
                      <HiOutlineExclamationTriangle className="w-3.5 h-3.5" />
                      <span>Configure your email in Settings before activating.</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>
                    {isScheduleActive ? 'Active' : 'Paused'}
                  </span>
                  <ToggleSwitch
                    checked={isScheduleActive}
                    onChange={handleToggleSchedule}
                    disabled={isTogglingSchedule || schedulerLoading || (!emailSaved && !isScheduleActive)}
                  />
                </div>
              </div>
            </section>

            {/* Manual Trigger */}
            <section className="border p-6" style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="text-sm font-serif font-medium tracking-widest uppercase mb-1" style={{ color: 'hsl(30 5% 15%)' }}>
                    Manual Analysis
                  </h2>
                  <p className="text-sm font-light tracking-wider" style={{ color: 'hsl(30 5% 50%)' }}>
                    Run the full Tesla stock analysis and email delivery pipeline on demand.
                  </p>
                </div>
                <button
                  onClick={handleRunAnalysis}
                  disabled={isRunning || sampleMode}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm tracking-widest uppercase border transition-all duration-200 disabled:opacity-40 flex-shrink-0"
                  style={{ background: 'hsl(40 30% 45%)', color: 'white', borderColor: 'hsl(40 30% 45%)', borderRadius: 0 }}
                >
                  {isRunning ? (
                    <>
                      <Spinner size="w-4 h-4" />
                      <span>Analyzing...</span>
                    </>
                  ) : (
                    <>
                      <HiOutlinePlay className="w-4 h-4" />
                      <span>Run Analysis Now</span>
                    </>
                  )}
                </button>
              </div>

              {/* Active agent indicator */}
              {activeAgentId && (
                <div className="mt-4 pt-4 border-t flex items-center gap-3" style={{ borderColor: 'hsl(30 10% 92%)' }}>
                  <Spinner size="w-4 h-4" />
                  <span className="text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>
                    Stock Analysis Coordinator processing...
                  </span>
                </div>
              )}
            </section>

            {/* Analysis History Feed */}
            <section>
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-sm font-serif font-medium tracking-widest uppercase" style={{ color: 'hsl(30 5% 15%)' }}>
                  Analysis Feed
                </h2>
                <span className="text-xs tracking-widest" style={{ color: 'hsl(30 5% 50%)' }}>
                  {displayAnalyses.length} {displayAnalyses.length === 1 ? 'result' : 'results'}
                </span>
              </div>

              {displayAnalyses.length === 0 ? (
                <div className="border p-10 text-center" style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
                  <HiOutlineBolt className="w-8 h-8 mx-auto mb-4" style={{ color: 'hsl(30 10% 80%)' }} />
                  <p className="text-sm font-light tracking-wider mb-1" style={{ color: 'hsl(30 5% 40%)' }}>
                    No analyses yet.
                  </p>
                  <p className="text-xs font-light tracking-wider" style={{ color: 'hsl(30 5% 60%)' }}>
                    Toggle the scheduler on or run a manual analysis to start receiving insights.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {displayAnalyses.map((entry, idx) => (
                    <AnalysisCard
                      key={entry.id}
                      entry={entry}
                      expanded={expandedCard === idx}
                      onToggle={() => setExpandedCard(expandedCard === idx ? null : idx)}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Execution History */}
            <section>
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-sm font-serif font-medium tracking-widest uppercase" style={{ color: 'hsl(30 5% 15%)' }}>
                  Run History
                </h2>
                <span className="text-xs tracking-widest" style={{ color: 'hsl(30 5% 50%)' }}>
                  {sampleMode ? SAMPLE_LOGS.length : logsTotal} total
                </span>
              </div>

              {displayLogs.length === 0 ? (
                <div className="border p-8 text-center" style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
                  <HiOutlineClock className="w-6 h-6 mx-auto mb-3" style={{ color: 'hsl(30 10% 80%)' }} />
                  <p className="text-sm font-light tracking-wider" style={{ color: 'hsl(30 5% 50%)' }}>
                    No execution history yet.
                  </p>
                </div>
              ) : (
                <div className="border overflow-hidden" style={{ borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
                  {/* Table header */}
                  <div className="grid grid-cols-12 gap-4 px-5 py-3 border-b" style={{ background: 'hsl(30 10% 95%)', borderColor: 'hsl(30 10% 88%)' }}>
                    <div className="col-span-4 text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>Timestamp</div>
                    <div className="col-span-3 text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>Status</div>
                    <div className="col-span-2 text-xs tracking-widest uppercase" style={{ color: 'hsl(30 5% 50%)' }}>Attempt</div>
                    <div className="col-span-3 text-xs tracking-widest uppercase text-right" style={{ color: 'hsl(30 5% 50%)' }}>Response</div>
                  </div>
                  {/* Table rows */}
                  {displayLogs.map((log) => (
                    <div key={log.id} className="grid grid-cols-12 gap-4 px-5 py-3 border-b last:border-b-0 items-center" style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 92%)' }}>
                      <div className="col-span-4 text-sm font-light tracking-wider" style={{ color: 'hsl(30 5% 25%)' }}>
                        {(() => {
                          try {
                            return new Date(log.executed_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
                          } catch {
                            return log.executed_at ?? 'N/A'
                          }
                        })()}
                      </div>
                      <div className="col-span-3">
                        {log.success ? (
                          <span className="inline-flex items-center gap-1.5 text-xs tracking-widest uppercase" style={{ color: 'hsl(142 50% 35%)' }}>
                            <HiOutlineCheck className="w-3.5 h-3.5" />
                            Success
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs tracking-widest uppercase" style={{ color: 'hsl(0 50% 45%)' }}>
                            <HiOutlineExclamationTriangle className="w-3.5 h-3.5" />
                            Failed
                          </span>
                        )}
                      </div>
                      <div className="col-span-2 text-sm font-light tracking-wider" style={{ color: 'hsl(30 5% 40%)' }}>
                        {log.attempt ?? 1} / {log.max_attempts ?? 3}
                      </div>
                      <div className="col-span-3 text-right text-xs font-light tracking-wider truncate" style={{ color: 'hsl(30 5% 50%)' }}>
                        {log.error_message ? log.error_message : log.response_status ? `HTTP ${log.response_status}` : '--'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Load more */}
              {!sampleMode && executionLogs.length < logsTotal && (
                <div className="mt-4 text-center">
                  <button
                    onClick={handleLoadMoreLogs}
                    disabled={loadingLogs}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs tracking-widest uppercase border transition-all duration-200 disabled:opacity-40"
                    style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)', color: 'hsl(30 5% 40%)', borderRadius: 0 }}
                  >
                    {loadingLogs ? <Spinner size="w-3.5 h-3.5" /> : <HiOutlineArrowPath className="w-3.5 h-3.5" />}
                    Load More
                  </button>
                </div>
              )}
            </section>

            {/* Agent Info Footer */}
            <section className="border p-5" style={{ background: 'hsl(30 10% 97%)', borderColor: 'hsl(30 10% 90%)', borderRadius: 0 }}>
              <div className="text-xs tracking-widest uppercase mb-3" style={{ color: 'hsl(30 5% 50%)' }}>Powered by</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  { name: 'Stock Analysis Coordinator', id: MANAGER_AGENT_ID, isActive: activeAgentId === MANAGER_AGENT_ID },
                  { name: 'Tesla Stock Research', id: RESEARCH_AGENT_ID, isActive: activeAgentId === RESEARCH_AGENT_ID },
                  { name: 'Email Delivery', id: EMAIL_AGENT_ID, isActive: activeAgentId === EMAIL_AGENT_ID },
                ].map((agent) => (
                  <div key={agent.id} className="flex items-center gap-2.5 px-3 py-2 border" style={{ background: 'hsl(0 0% 100%)', borderColor: 'hsl(30 10% 88%)', borderRadius: 0 }}>
                    <span className="w-2 h-2 flex-shrink-0" style={{ background: agent.isActive ? 'hsl(40 30% 45%)' : 'hsl(30 10% 80%)', borderRadius: 0 }} />
                    <span className="text-xs tracking-wider font-light" style={{ color: 'hsl(30 5% 30%)' }}>{agent.name}</span>
                  </div>
                ))}
              </div>
            </section>

          </main>

          {/* Settings Panel */}
          <SettingsPanel
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            emailInput={emailInput}
            setEmailInput={setEmailInput}
            emailSaved={emailSaved}
            onSaveEmail={handleSaveEmail}
            isSavingEmail={isSavingEmail}
            schedule={currentSchedule}
            statusMessage={settingsStatus}
            onDismissStatus={() => setSettingsStatus(null)}
          />

        </div>
      </div>
    </ErrorBoundary>
  )
}
