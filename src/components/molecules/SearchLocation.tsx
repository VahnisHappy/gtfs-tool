import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { geoApi } from '../../services/api'
import type { GeocodingResult } from '../../services/api'
import {
  FOCUS_RING_FLUSH, MAP_ICON_BUTTON, MAP_ICON_BUTTON_OPEN, MAP_POPOVER_RADIUS, MAP_POPOVER_SURFACE, MAP_SEARCH_FIELD, NAV_HOVER, POPOVER_MOTION, POPOVER_TIMEOUT_MS,
} from '../../theme/styles'
import { usePresence } from '../../hooks/usePresence'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss'
import { useSelector, useStore } from 'react-redux'
import type { RootState } from '../../store'
import { isAnyDetailOpen } from '../../store/slices/appSlice'
import { rightPanelOpen, zoomToBoundsPadding, zoomToPoint } from '../../services/mapFocus'

export type SearchLocationProps = {
  map: mapboxgl.Map | null
  placeholder?: string
}

/** What the search says in place of results */
const SEARCH_MESSAGES = {
  none: 'no places found',
  failed: 'search is not available. Try again.',
} as const

/**
 * Below the button, right-aligned: 20rem wide, or the room left of the button
 * if that is less (the button sits 10 px from the edge, or left of an open
 * right panel: TOP_CONTROLS_RIGHT), so the screen edge never cuts it off
 */
const BOX_WIDTH = {
  closed: 'w-[min(20rem,calc(100vw-20px))]',
  open: 'w-[min(20rem,calc(100vw-370px))]',
} as const

/**
 * The map's place search: a square button, the size of the other top controls,
 * that opens a search field below it (a form field's size in the map controls'
 * glass) with the results under it. Enter searches, or picks the result chosen
 * with the arrow keys. Esc clears the text, then closes with the focus back on
 * the button; so do the button and a picked result. A click outside closes it
 * (on the map it does nothing else), and only one of it and the map style menu
 * is open at a time (usePopoverDismiss).
 */
export default function SearchLocation({ map, placeholder = 'search for a place' }: SearchLocationProps) {
  const store = useStore<RootState>()
  const panelOpen = useSelector((state: RootState) => rightPanelOpen(state.appState, isAnyDetailOpen(state.appState)))
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GeocodingResult[]>([])
  const [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const boxId = useId()
  const listId = useId()
  const { phase, present, shown, onTransitionEnd } = usePresence(open, POPOVER_TIMEOUT_MS)

  /** No text, no results, no message */
  const reset = () => {
    setQuery('')
    setResults([])
    setActive(-1)
    setMessage(null)
  }
  const openSearch = () => {
    reset()
    setOpen(true)
  }
  /** Close; returnFocus puts the focus back on the search button (not after a click elsewhere) */
  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) buttonRef.current?.focus()
  }, [])

  // Focus the field as soon as it is there
  useEffect(() => {
    if (open && present) inputRef.current?.focus()
  }, [open, present])

  const dismiss = useCallback(() => close(false), [close])
  usePopoverDismiss(open, rootRef, dismiss, { shieldMap: true })

  const handleSearch = useCallback(async () => {
    const trimmed = query.trim()
    if (!trimmed || !map) return

    setLoading(true)
    setMessage(null)
    setResults([])
    setActive(-1)

    try {
      const data = await geoApi.geocode(trimmed)
      setResults(data)
      if (data.length === 0) setMessage(SEARCH_MESSAGES.none)
    } catch {
      setMessage(SEARCH_MESSAGES.failed)
    } finally {
      setLoading(false)
    }
  }, [query, map])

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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!open) return
    if (e.key === 'Escape') {
      e.preventDefault()
      // The text first; an empty search closes
      if (query !== '') {
        reset()
        inputRef.current?.focus()
      } else {
        close(true)
      }
    } else if (e.target === inputRef.current && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length > 0) {
      e.preventDefault()
      const n = results.length
      // Down from none: the first; up from none: the last; both wrap around
      setActive(i => (e.key === 'ArrowDown' ? (i + 1) % n : i <= 0 ? n - 1 : i - 1))
    } else if (e.key === 'Enter' && e.target === inputRef.current) {
      e.preventDefault()
      if (active >= 0 && results[active]) handleSelect(results[active])
      else handleSearch()
    }
  }

  /** The clear button (only while there is text): clears it, the focus stays in the field */
  const handleClear = () => {
    reset()
    inputRef.current?.focus()
  }

  const optionId = (i: number) => `${listId}-${i}`

  return (
    <div ref={rootRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (open ? close(true) : openSearch())}
        aria-label="search for a place"
        aria-expanded={open}
        aria-controls={present ? boxId : undefined}
        // Square, the top controls' shape; while open, the shared selected colours
        className={`${MAP_ICON_BUTTON} ${open ? MAP_ICON_BUTTON_OPEN : ''}`}
      >
        <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" viewBox="0 0 256 256">
          <path d="M232.49,215.51,185,168a92.12,92.12,0,1,0-17,17l47.53,47.54a12,12,0,0,0,17-17ZM44,112a68,68,0,1,1,68,68A68.07,68.07,0,0,1,44,112Z"></path>
        </svg>
      </button>

      {present && (
        <div
          id={boxId}
          role="search"
          aria-label="search for a place"
          // Out of reach while closing
          inert={phase === 'exit'}
          onTransitionEnd={onTransitionEnd}
          // Nothing here clips, so the field's ring is drawn whole, outside its border
          className={`absolute right-0 top-full mt-2 flex flex-col gap-1.5 ${BOX_WIDTH[panelOpen ? 'open' : 'closed']} ${POPOVER_MOTION.base} ${
            shown ? POPOVER_MOTION.shown : POPOVER_MOTION.hidden
          }`}
        >
          <div className={MAP_SEARCH_FIELD}>
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={results.length > 0}
              aria-controls={listId}
              aria-activedescendant={active >= 0 ? optionId(active) : undefined}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(-1) }}
              placeholder={placeholder}
              aria-label={placeholder}
              // The ring is the field's (MAP_SEARCH_FIELD): the text box draws none of its own
              className={`h-full min-w-0 flex-1 ${MAP_POPOVER_RADIUS} border-none bg-transparent px-2.5 text-sm text-ink outline-none focus-visible:outline-none placeholder:text-placeholder`}
            />
            {loading && (
              <svg aria-hidden="true" className="mr-2 size-4 shrink-0 animate-spin text-ink-muted" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" strokeOpacity="0.25" />
                <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            )}
            {query !== '' && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="clear search"
                className={`mr-1 flex size-6 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-panel-hover hover:text-ink ${FOCUS_RING_FLUSH}`}
              >
                <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="12" height="12" fill="currentColor" viewBox="0 0 256 256">
                  <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path>
                </svg>
              </button>
            )}
          </div>

          {/* No results or a failed search: said here (and read out); empty and out of sight otherwise */}
          <div role="status" className={message ? `${MAP_POPOVER_SURFACE} px-3 py-2 text-sm text-ink-muted` : 'sr-only'}>{message}</div>

          {results.length > 0 && (
            <ul
              id={listId}
              role="listbox"
              aria-label="search results"
              className={`max-h-[min(320px,calc(100vh-8rem))] overflow-y-auto py-1 ${MAP_POPOVER_SURFACE}`}
            >
              {results.map((r, i) => (
                <li
                  key={r.place_id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  onClick={() => handleSelect(r)}
                  onMouseMove={() => setActive(i)}
                  // The shared hover; the option chosen with the arrow keys also has the focus ring
                  className={`cursor-pointer px-3 py-2 transition-colors ${NAV_HOVER} ${i === active ? 'bg-nav-hover text-nav-hover-ink ring-2 ring-inset ring-focus' : 'text-ink'}`}
                >
                  <div className="truncate text-sm font-medium">{r.display_name.split(',')[0]}</div>
                  <div className="mt-0.5 truncate text-xs text-ink-muted">{r.display_name}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
