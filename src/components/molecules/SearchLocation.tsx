import { useRef, useState, useCallback } from 'react'
import { geoApi } from '../../services/api'
import type { GeocodingResult } from '../../services/api'

export type SearchLocationProps = {
  map: mapboxgl.Map | null
  accessToken: string
  position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'
  placeholder?: string
}

export default function SearchLocation({
  map,
  placeholder = 'Search for a location'
}: SearchLocationProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GeocodingResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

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

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        handleSearch()
      }
    },
    [handleSearch],
  )

  const handleSelect = useCallback(
    (result: GeocodingResult) => {
      if (!map) return

      // Fly to location
      if (result.boundingbox && result.boundingbox.length === 4) {
        const [south, north, west, east] = result.boundingbox
        map.fitBounds(
          [[west, south], [east, north]],
          { padding: 50, maxZoom: 16, duration: 1500 },
        )
      } else {
        map.flyTo({
          center: [result.lon, result.lat],
          zoom: 14,
          duration: 1500,
        })
      }

      setResults([])
      setQuery('')
      setTimeout(() => setIsOpen(false), 300)
    },
    [map],
  )

  return (
    <div className="absolute top-2 right-2.5 z-[1000]">
      {!isOpen ? (
        <button
          onClick={() => {
            setIsOpen(true)
            setTimeout(() => inputRef.current?.focus(), 100)
          }}
          className="bg-white hover:bg-gray-50 text-gray-700 p-1 rounded-md shadow-lg transition-colors"
          aria-label="Open search"
          title="Search location"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" fill="currentColor" viewBox="0 0 256 256">
            <path d="M232.49,215.51,185,168a92.12,92.12,0,1,0-17,17l47.53,47.54a12,12,0,0,0,17-17ZM44,112a68,68,0,1,1,68,68A68.07,68.07,0,0,1,44,112Z"></path>
          </svg>
        </button>
      ) : (
        <div className="bg-white rounded-md shadow-lg" style={{ minWidth: '320px' }}>
          <div className="flex items-center gap-1 p-1.5">
            {/* Search icon */}
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="#9ca3af" viewBox="0 0 256 256" className="flex-shrink-0 ml-1">
              <path d="M232.49,215.51,185,168a92.12,92.12,0,1,0-17,17l47.53,47.54a12,12,0,0,0,17-17ZM44,112a68,68,0,1,1,68,68A68.07,68.07,0,0,1,44,112Z"></path>
            </svg>
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className="flex-1 px-2 py-1.5 text-sm text-gray-800 bg-transparent border-none outline-none"
            />
            {loading && (
              <svg className="animate-spin h-4 w-4 text-gray-400 flex-shrink-0" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            )}
            <button
              onClick={() => {
                setIsOpen(false)
                setQuery('')
                setResults([])
                setError(null)
              }}
              className="hover:bg-gray-100 text-gray-600 px-2 py-1.5 rounded transition-colors flex-shrink-0"
              aria-label="Close search"
              title="Close"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256">
                <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path>
              </svg>
            </button>
          </div>

          {/* Results dropdown */}
          {(results.length > 0 || error) && (
            <div className="border-t border-gray-100 max-h-[300px] overflow-y-auto">
              {error && (
                <div className="px-3 py-2 text-sm text-gray-500">{error}</div>
              )}
              {results.map((r) => (
                <button
                  key={r.place_id}
                  onClick={() => handleSelect(r)}
                  className="w-full text-left px-3 py-2 hover:bg-gray-50 transition-colors"
                >
                  <div className="text-sm font-medium text-gray-800 truncate">
                    {r.display_name.split(',')[0]}
                  </div>
                  <div className="text-xs text-gray-500 truncate mt-0.5">
                    {r.display_name}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}