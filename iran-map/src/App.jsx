import { useState, useCallback, useEffect, useRef } from 'react'
import Header from './components/Header'
import Sidebar from './components/Sidebar'
import MapView from './components/MapView'
import ToastContainer from './components/ToastContainer'

function loadCustomZones() {
  try {
    const raw = localStorage.getItem('iran-map-custom-zones')
    return raw ? JSON.parse(raw) : []
  } catch { return [] }
}

function loadPinnedLocation() {
  try {
    const raw = localStorage.getItem('iran-map-pinned-location')
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed?.lat !== 'number' || typeof parsed?.lng !== 'number') return null
    return { lat: parsed.lat, lng: parsed.lng }
  } catch {
    return null
  }
}

function toPinCacheKey(point) {
  return `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`
}

function extractPlaceName(payload) {
  if (!payload || typeof payload !== 'object') return ''
  const address = payload.address || {}
  return (
    payload.name
    || address.neighbourhood
    || address.suburb
    || address.village
    || address.town
    || address.city_district
    || address.city
    || address.county
    || address.state
    || payload.display_name
    || ''
  )
}

export default function App() {
  const [view, setView] = useState('provinces')   // 'provinces' | 'counties'
  const [currentProvince, setCurrentProvince] = useState(null)
  const [selectedCounties, setSelectedCounties] = useState(new Map())
  const [customZones, setCustomZones] = useState(loadCustomZones)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [toasts, setToasts] = useState([])
  const [drawingMode, setDrawingMode] = useState(false)
  const [pinMode, setPinMode] = useState(false)
  const [pinnedLocation, setPinnedLocation] = useState(loadPinnedLocation)
  const [pinnedPlaceName, setPinnedPlaceName] = useState('')
  const [pinnedPlaceStatus, setPinnedPlaceStatus] = useState('idle')
  const pinNameCacheRef = useRef(new Map())

  useEffect(() => {
    localStorage.setItem('iran-map-custom-zones', JSON.stringify(customZones))
  }, [customZones])

  useEffect(() => {
    if (pinnedLocation) {
      localStorage.setItem('iran-map-pinned-location', JSON.stringify(pinnedLocation))
    } else {
      localStorage.removeItem('iran-map-pinned-location')
    }
  }, [pinnedLocation])

  useEffect(() => {
    if (!pinnedLocation) {
      setPinnedPlaceName('')
      setPinnedPlaceStatus('idle')
      return
    }

    const cacheKey = toPinCacheKey(pinnedLocation)
    const cachedName = pinNameCacheRef.current.get(cacheKey)
    if (cachedName) {
      setPinnedPlaceName(cachedName)
      setPinnedPlaceStatus('ready')
      return
    }

    const controller = new AbortController()

    const resolvePlaceName = async () => {
      setPinnedPlaceStatus('loading')
      setPinnedPlaceName('')
      try {
        const params = new URLSearchParams({
          lat: String(pinnedLocation.lat),
          lon: String(pinnedLocation.lng),
          format: 'jsonv2',
          zoom: '18',
          addressdetails: '1',
          'accept-language': 'fa,en',
        })
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Reverse geocode failed')

        const payload = await response.json()
        const placeName = extractPlaceName(payload) || 'No name found'
        pinNameCacheRef.current.set(cacheKey, placeName)
        setPinnedPlaceName(placeName)
        setPinnedPlaceStatus('ready')
      } catch (error) {
        if (error?.name === 'AbortError') return
        setPinnedPlaceName('Place name unavailable')
        setPinnedPlaceStatus('error')
      }
    }

    resolvePlaceName()
    return () => controller.abort()
  }, [pinnedLocation])

  const showToast = useCallback((message) => {
    const id = Date.now() + Math.random()
    setToasts(prev => [...prev, { id, message }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 2800)
  }, [])

  const drillInto = useCallback((province) => {
    setCurrentProvince(province)
    setView('counties')
    setDrawingMode(false)
    showToast(`Ø§Ø³ØªØ§Ù† ${province.name_fa}`)
  }, [showToast])

  const goBack = useCallback(() => {
    setView('provinces')
    setCurrentProvince(null)
    setDrawingMode(false)
  }, [])

  const toggleCounty = useCallback((provinceId, provinceFa, countyFa, countyEn) => {
    const key = `${provinceId}::${countyFa}`
    setSelectedCounties(prev => {
      const next = new Map(prev)
      if (next.has(key)) {
        next.delete(key)
        showToast(`${countyFa} Ø­Ø°Ù Ø´Ø¯`)
      } else {
        next.set(key, { province_id: provinceId, province_fa: provinceFa, county_fa: countyFa, county_en: countyEn })
        showToast(`${countyFa} Ø§Ù†ØªØ®Ø§Ø¨ Ø´Ø¯ âœ“`)
      }
      return next
    })
  }, [showToast])

  const removeSelection = useCallback((key) => {
    setSelectedCounties(prev => {
      const next = new Map(prev)
      const item = next.get(key)
      if (item) {
        next.delete(key)
        showToast(`${item.county_fa} Ø­Ø°Ù Ø´Ø¯`)
      }
      return next
    })
  }, [showToast])

  const clearAll = useCallback(() => {
    setSelectedCounties(new Map())
    showToast('Ù‡Ù…Ù‡ Ø§Ù†ØªØ®Ø§Ø¨â€ŒÙ‡Ø§ Ù¾Ø§Ú© Ø´Ø¯Ù†Ø¯')
  }, [showToast])

  const addCustomZone = useCallback((zone) => {
    setCustomZones(prev => [...prev, zone])
    showToast(`Ù…Ù†Ø·Ù‚Ù‡ Â«${zone.name}Â» Ø§Ø¶Ø§ÙÙ‡ Ø´Ø¯ âœ“`)
  }, [showToast])

  const removeCustomZone = useCallback((zoneId) => {
    setCustomZones(prev => {
      const zone = prev.find(z => z.id === zoneId)
      if (zone) showToast(`Ù…Ù†Ø·Ù‚Ù‡ Â«${zone.name}Â» Ø­Ø°Ù Ø´Ø¯`)
      return prev.filter(z => z.id !== zoneId)
    })
  }, [showToast])

  const clearCustomZones = useCallback(() => {
    setCustomZones([])
    showToast('Ù‡Ù…Ù‡ Ù…Ù†Ø§Ø·Ù‚ Ø³ÙØ§Ø±Ø´ÛŒ Ù¾Ø§Ú© Ø´Ø¯Ù†Ø¯')
  }, [showToast])

  const togglePinMode = useCallback(() => {
    setPinMode(prev => {
      const next = !prev
      if (next) setDrawingMode(false)
      return next
    })
  }, [])

  const updatePinnedLocation = useCallback((point) => {
    if (!point || typeof point.lat !== 'number' || typeof point.lng !== 'number') return
    setPinnedLocation({ lat: point.lat, lng: point.lng })
  }, [])

  const clearPinnedLocation = useCallback(() => {
    setPinnedLocation(null)
  }, [])

  return (
    <>
      <Header
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen(s => !s)}
        onClearAll={clearAll}
        view={view}
        onGoBack={goBack}
        currentProvince={currentProvince}
        selectionCount={selectedCounties.size}
        drawingMode={drawingMode}
        onToggleDrawing={() => {
          setDrawingMode(d => {
            const next = !d
            if (next) setPinMode(false)
            return next
          })
        }}
        pinMode={pinMode}
        pinnedLocation={pinnedLocation}
        onTogglePinMode={togglePinMode}
        onClearPin={clearPinnedLocation}
      />

      <div className="main-layout">
        <Sidebar
          open={sidebarOpen}
          view={view}
          currentProvince={currentProvince}
          selectedCounties={selectedCounties}
          customZones={customZones}
          onDrillInto={drillInto}
          onGoBack={goBack}
          onToggleCounty={toggleCounty}
          onRemoveSelection={removeSelection}
          onRemoveCustomZone={removeCustomZone}
          onClearCustomZones={clearCustomZones}
          pinnedLocation={pinnedLocation}
          pinnedPlaceName={pinnedPlaceName}
          pinnedPlaceStatus={pinnedPlaceStatus}
          onClearPin={clearPinnedLocation}
        />

        <MapView
          view={view}
          currentProvince={currentProvince}
          selectedCounties={selectedCounties}
          customZones={customZones}
          drawingMode={drawingMode}
          pinMode={pinMode}
          pinnedLocation={pinnedLocation}
          onDrillInto={drillInto}
          onToggleCounty={toggleCounty}
          onGoBack={goBack}
          onAddCustomZone={addCustomZone}
          onRemoveCustomZone={removeCustomZone}
          sidebarOpen={sidebarOpen}
          onSetDrawingMode={setDrawingMode}
          onSetPinnedLocation={updatePinnedLocation}
        />
      </div>

      <ToastContainer toasts={toasts} />
    </>
  )
}
