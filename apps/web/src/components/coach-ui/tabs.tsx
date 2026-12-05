"use client"

import type { ReactNode } from "react"

export type TabItem = { key: string; label: ReactNode }

/** Pestañas con subrayado (2 px de acento bajo la activa). Sin píldoras. */
export function Tabs({ items, value, onChange, label }: {
  items: TabItem[]
  value: string
  onChange: (key: string) => void
  label: string
}) {
  return (
    <div role="tablist" aria-label={label} className="cu-tabs">
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={t.key === value}
          className="cu-tab"
          onClick={() => onChange(t.key)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
