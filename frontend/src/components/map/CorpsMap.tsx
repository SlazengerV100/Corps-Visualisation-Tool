import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup, GeoJSON, useMap } from 'react-leaflet'
import type { FeatureCollection } from 'geojson'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useTheme } from '@mui/material/styles'
import GlobalStyles from '@mui/material/GlobalStyles'
import type { Corps } from './CorpsDetails.tsx'
import { apiFetch } from '../../api.ts'

const corpsZoom = 10

// Places just past the 180° meridian, such as Tonga and Samoa, sit beside Fiji rather than across the world
const positionOf = (corps: Corps): L.LatLngTuple => [corps.lat, corps.lng < 0 ? corps.lng + 360 : corps.lng]

const pinIcon = (colour: string) => new L.Icon({
    iconUrl: `https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-${colour}.png`,
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41]
})
const defaultIcon = pinIcon('blue')
const selectedIcon = pinIcon('red')
const closedIcon = pinIcon('grey')

interface LocalAreaBoundary {
    areas: { name: string, population: number, reach: number, share: number, boundary: number[][][][] }[]
}

const toFeatures = ({ areas }: LocalAreaBoundary): FeatureCollection => ({
    type: 'FeatureCollection',
    features: areas.map(({ name, population, reach, share, boundary }) => ({
        type: 'Feature',
        properties: { name, population, reach, share },
        geometry: { type: 'MultiPolygon', coordinates: boundary }
    }))
})

const percent = (share: number) => `${Math.round(share * 100)}%`

// Areas only show a tooltip on hover, so clicking one neither focuses it, drawing the browser's outline, nor shows a pointer
const areaClass = 'map-area'
const areaStyles = <GlobalStyles styles={{ [`.leaflet-container path.${areaClass}`]: { cursor: 'inherit', outline: 'none' } }} />

/**
 * Tells Leaflet whenever its container resizes, such as when the divider beside it is dragged; on its own it notices only the window resizing
 */
const FollowContainerSize = () => {
    const map = useMap()
    useEffect(() => {
        const observer = new ResizeObserver(() => map.invalidateSize())
        observer.observe(map.getContainer())
        return () => observer.disconnect()
    }, [map])
    return null
}

/**
 * Map fitted to the corps given, that zooms in to the selected one when further out, and otherwise only pans to keep it in view
 */
const CorpsMap = ({ corpsData, selectedCorps, onCorpsSelect }: {
    corpsData: Corps[]
    selectedCorps: Corps | null
    onCorpsSelect: (corps: Corps) => void
}) => {
    const nzCenter: L.LatLngTuple = [-41.2865, 174.7762] // Wellington coordinates as center
    const theme = useTheme()
    const mapRef = useRef<L.Map | null>(null)
    const [today] = useState(() => new Date())
    const [hoveredCorps, setHoveredCorps] = useState<Corps | null>(null)
    // Each corps' local area, fetched the first time it is hovered or selected; null when it has none
    const [localAreas, setLocalAreas] = useState<Map<string, FeatureCollection | null>>(new Map())
    const highlighted = hoveredCorps ?? selectedCorps
    const highlightedArea = highlighted ? localAreas.get(highlighted.id) : undefined

    useEffect(() => {
        if (!highlighted || localAreas.has(highlighted.id)) return
        const { id } = highlighted
        const fetchLocalArea = async () => {
            try {
                const response = await apiFetch(`/api/corps/${id}/local-area/boundary`)
                const features = response.ok ? toFeatures(await response.json()) : null
                setLocalAreas(previous => new Map(previous).set(id, features))
            } catch {
                console.error(`Failed to fetch the local area of corps ${id}`)
            }
        }
        void fetchLocalArea()
    }, [highlighted, localAreas])

    useEffect(() => {
        const map = mapRef.current
        if (!map) return

        const centre = map.getCenter()
        map.invalidateSize()
        if (selectedCorps) {
            const position = positionOf(selectedCorps)
            if (map.getZoom() < corpsZoom) {
                map.setView(position, corpsZoom)
            } else {
                map.panInside(position)
            }
        } else {
            map.closePopup()
            map.setView(centre, map.getZoom())
        }
    }, [selectedCorps])

    useEffect(() => {
        const map = mapRef.current
        if (!map || !corpsData.length) return
        map.fitBounds(L.latLngBounds(corpsData.map(positionOf)))
    }, [corpsData])

    const isClosed = (corps: Corps) => corps.closingDate !== null && new Date(corps.closingDate) <= today

    const iconOf = (corps: Corps) => {
        if (selectedCorps?.id === corps.id) return selectedIcon
        return isClosed(corps) ? closedIcon : defaultIcon
    }

    return (
        <MapContainer
            ref={mapRef}
            center={nzCenter}
            zoom={6}
            style={{ height: '100%' }}
        >
            {areaStyles}
            <FollowContainerSize />
            <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Local areas from <a href="https://www.stats.govt.nz/">Stats NZ</a> data, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>'
            />
            {highlighted && highlightedArea && (
                <GeoJSON
                    key={highlighted.id}
                    data={highlightedArea}
                    style={{ color: theme.palette.primary.main, weight: 2, opacity: 1, fillOpacity: 0.3, className: areaClass }}
                    onEachFeature={(feature, layer) => layer.bindTooltip(
                        `${feature.properties.name}: ${feature.properties.share < 1 ? `${percent(feature.properties.share)} shared, ` : ''}${feature.properties.population.toLocaleString('en-NZ')} people, ${percent(feature.properties.reach)} reached`,
                        { sticky: true }
                    )}
                />
            )}
            {corpsData.map((corps) => (
                <Marker
                    key={corps.id}
                    position={positionOf(corps)}
                    icon={iconOf(corps)}
                    zIndexOffset={iconOf(corps) === closedIcon ? -1000 : 0}
                    eventHandlers={{
                        click: (e) => {
                            onCorpsSelect(corps)
                            e.target.openPopup()
                        },
                        mouseover: (e) => {
                            setHoveredCorps(corps)
                            e.target.openPopup()
                        },
                        mouseout: (e) => {
                            setHoveredCorps(null)
                            e.target.closePopup()
                        }
                    }}
                >
                    <Popup autoPan={false}>
                        <div style={{ fontFamily: theme.typography.fontFamily }}>
                            <h3>{corps.name}</h3>
                            <h4>{corps.area}</h4>
                            <p>{[corps.address, corps.city].filter(Boolean).join(', ')}</p>
                            {isClosed(corps) && corps.closingDate && (
                                <p>Closed on {new Date(corps.closingDate).toLocaleDateString('en-NZ')}.</p>
                            )}
                        </div>
                    </Popup>
                </Marker>
            ))}
        </MapContainer>
    );
};

export default CorpsMap;
