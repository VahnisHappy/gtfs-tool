import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { geoApi } from '../../services/api'
import type { GeocodingResult } from '../../services/api'
import { DETAIL_PANEL_FILL, MAP_CONTROL, PANEL_FRAME } from '../atoms/glass'
import { usePresence } from '../../hooks/usePresence'
import { useStore } from 'react-redux'
import type { RootState } from '../../store'
import { isAnyDetailOpen } from '../../store/slices/appSlice'
import { rightPanelOpen, zoomToBoundsPadding, zoomToPoint } from '../../services/mapFocus'

export type SearchLocationProps = {
  map: mapboxgl.Map | null
  placeholder?: string
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/** Opens in 180 ms (ease-out) and closes in 150 ms (ease-in); the exit falls back to this timeout */
const POPOVER_TIMEOUT_MS = 250
/** Open: fade in, 4 px down, scale 0.98 → 1. Closed: the reverse */
const POPOVER_MOTION = {
  base: 'origin-top-right transition-[opacity,translate,scale] motion-reduce:transition-none',
  shown: 'translate-y-0 scale-100 opacity-100 duration-180 ease-out',
  hidden: '-translate-y-1 scale-98 opacity-0 duration-150 ease-in',
} as const

/**
 * The map's place search: a square button, the size of the other top controls,
 * that opens a popover below it (right-aligned, 8 px down, 320 px wide, in the
 * right panels' glass) with the field, a clear button and the suggestions.
 * The button never changes size, so nothing beside it moves. The popover
 * closes on the button, Esc, a picked result or a click outside; the clear
 * button clears the text first and closes an empty search.
 */
export default function SearchLocation({ map, placeholder = 'Search for a location' }: SearchLocationProps) {
  const store = useStore<RootState>()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GeocodingResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const popoverId = useId()
  const { phase, present, shown, onTransitionEnd } = usePresence(open, POPOVER_TIMEOUT_MS)

  /** Open with an empty field */
  const openSearch = () => {
    setQuery('')
    setResults([])
    setError(null)
    setOpen(true)
  }
  /** Close; returnFocus puts the focus back on the search button (not after a click elsewhere) */
  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) buttonRef.current?.focus()
  }, [])

  // Focus the field as soon as the popover is there
  useEffect(() => {
    if (open && present) inputRef.current?.focus()
  }, [open, present])

  // A click outside the button and the popover closes it
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, close])

  const handleSearch = useCallback(async () => {
    const trimmed = query.trim()
    if (!trimmed || !map) return

    setLoading(true)
    setError(null)
    setResults([])

    try {
      const data = await geoApi.geocode(trimmed)
      setResults(data)
      if (data.length === 0) {
        setError('No results found')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed')
    } finally {
      setLoading(false)
    }
  }, [query, map])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault()
      close(true)
    } else if (e.key === 'Enter' && e.target === inputRef.current) {
      e.preventDefault()
      handleSearch()
    }
  }

  /** The clear button: clears the text first, closes when there is none */
  const handleClear = () => {
    if (query === '') {
      close(true)
      return
    }
    setQuery('')
    setResults([])
    setError(null)
    inputRef.current?.focus()
  }

  const handleSelect = (result: GeocodingResult) => {
    if (!map) return
    // Into the part of the map the panels leave visible (the map's own padding stays 0)
    const app = store.getState().appState
    const rightOpen = rightPanelOpen(app, isAnyDetailOpen(app))
    if (result.boundingbox && result.boundingbox.length === 4) {
      const [south, north, west, east] = result.boundingbox
      const padding = zoomToBoundsPadding(rightOpen, { top: 50, right: 50, bottom: 50, left: 50 })
      map.fitBounds([[west, south], [east, north]], { padding, maxZoom: 16, duration: 1500 })
    } else {
      map.flyTo({ ...zoomToPoint([result.lon, result.lat], 14, rightOpen), duration: 1500 })
    }
    close(true)
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (open ? close(true) : openSearch())}
        aria-label="Search for a location"
        aria-expanded={open}
        aria-controls={present ? popoverId : undefined}
        // Square, the top controls' shape; while open it shows as pressed
        className={`${MAP_CONTROL} flex w-9.5 items-center justify-center transition-colors ${focusRing} ${
          open ? 'bg-glass-hover! text-ink' : 'text-ink hover:text-ink'
        }`}
      >
        <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" viewBox="0 0 256 256">
          <path d="M232.49,215.51,185,168a92.12,92.12,0,1,0-17,17l47.53,47.54a12,12,0,0,0,17-17ZM44,112a68,68,0,1,1,68,68A68.07,68.07,0,0,1,44,112Z"></path>
        </svg>
      </button>

      {present && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Search for a location"
          // Out of reach while closing
          inert={phase === 'exit'}
          onTransitionEnd={onTransitionEnd}
          className={`absolute right-0 top-full mt-2 flex max-h-[min(360px,calc(100vh-5rem))] w-80 flex-col overflow-hidden ${PANEL_FRAME} ${DETAIL_PANEL_FILL} ${POPOVER_MOTION.base} ${
            shown ? POPOVER_MOTION.shown : POPOVER_MOTION.hidden
          }`}
        >
          <div className="flex shrink-0 items-center gap-1 border-b border-line p-1.5 pl-3 focus-within:ring-2 focus-within:ring-inset focus-within:ring-focus">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              aria-label={placeholder}
              className="min-w-0 flex-1 border-none bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
            />
            {loading && (
              <svg aria-hidden="true" className="size-4 shrink-0 animate-spin text-ink-muted" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" strokeOpacity="0.25" />
                <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            )}
            <button
              type="button"
              onClick={handleClear}
              aria-label={query === '' ? 'Close search' : 'Clear search'}
              className={`flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-panel-hover hover:text-ink ${focusRing}`}
            >
              <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="currentColor" viewBox="0 0 256 256">
                <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path>
              </svg>
            </button>
          </div>

          {(error || results.length > 0) && (
            <div className="min-h-0 overflow-y-auto py-1">
              {error && <div role="status" className="px-3 py-2 text-sm text-ink-muted">{error}</div>}
              {results.length > 0 && (
                <ul aria-label="Search results">
                  {results.map((r) => (
                    <li key={r.place_id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(r)}
                        className={`w-full px-3 py-2 text-left transition-colors hover:bg-panel-hover focus-visible:bg-panel-hover ${focusRing} focus-visible:ring-inset`}
                      >
                        <div className="truncate text-sm font-medium text-ink">{r.display_name.split(',')[0]}</div>
                        <div className="mt-0.5 truncate text-xs text-ink-muted">{r.display_name}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
