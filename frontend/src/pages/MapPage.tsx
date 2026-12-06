import { useEffect, useMemo, useState } from "react";
import Box from '@mui/material/Box'
import Autocomplete from '@mui/material/Autocomplete'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import CorpsMap from "../components/map/CorpsMap.tsx";
import CorpsDetails, { type Corps } from "../components/map/CorpsDetails.tsx";
import { apiFetch } from "../api.ts";

// Neither the map nor the details narrow past this, so each stays usable however the divider is dragged
const minPaneWidth = 320
// How much of the page each arrow key press on the divider moves it
const keyboardStep = 0.05
const clampShare = (share: number) => Math.min(Math.max(share, 0), 1)

/**
 * Map of the region's corps, beside the details of the selected one when there is one, with a divider to resize them
 */
export default function MapPage({ region }: { region: string }) {
    const [chosenCorps, setSelectedCorps] = useState<Corps | null>(null);
    // The share of the page's width the details take; they start at half
    const [detailsShare, setDetailsShare] = useState(0.5)
    const [allCorps, setAllCorps] = useState<Corps[]>([])
    const corpsData = useMemo(() => allCorps.filter(c => c.region === region), [allCorps, region])
    const selectedCorps = chosenCorps?.region === region ? chosenCorps : null

    useEffect(() => {
        const fetchCorpsData = async () => {
            try {
                const response = await apiFetch('/api/corps')
                if (!response.ok) {
                    setAllCorps([])
                    return
                }
                const data = await response.json()
                setAllCorps(data)
            } catch {
                console.error(`Failed to fetch corps data`)
                setAllCorps([])
            }
        }
        void fetchCorpsData()
    }, [])

    return (
        <Box
            sx={{
                flex: 1,
                display: 'flex',
                height: '100%',
                overflow: 'hidden',
            }}
        >
            {/* The map's own stacking context keeps Leaflet's layers beneath the divider's grip, which overlaps it */}
            <Box sx={{ flex: 1, minWidth: minPaneWidth, height: '100%', position: 'relative', zIndex: 0 }}>
                <CorpsMap corpsData={corpsData} selectedCorps={selectedCorps} onCorpsSelect={setSelectedCorps} />
                <Paper
                    elevation={3}
                    sx={{ position: 'absolute', top: 10, right: 10, zIndex: 1000, width: 280 }}
                >
                    <Autocomplete
                        size="small"
                        options={corpsData.toSorted((a, b) => a.area.localeCompare(b.area) || a.name.localeCompare(b.name))}
                        groupBy={corps => corps.area}
                        getOptionLabel={corps => corps.name}
                        isOptionEqualToValue={(option, value) => option.id === value.id}
                        value={selectedCorps}
                        onChange={(_, corps) => setSelectedCorps(corps)}
                        renderInput={params => <TextField {...params} placeholder="Search corps" />}
                    />
                </Paper>
            </Box>

            {selectedCorps && (
                <Box
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize corps details"
                    aria-valuenow={Math.round(detailsShare * 100)}
                    tabIndex={0}
                    onPointerDown={event => {
                        event.preventDefault()
                        event.currentTarget.setPointerCapture(event.pointerId)
                    }}
                    onPointerMove={event => {
                        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
                        const page = event.currentTarget.parentElement!.getBoundingClientRect()
                        setDetailsShare(clampShare((page.right - event.clientX) / page.width))
                    }}
                    onKeyDown={event => {
                        const step = { ArrowLeft: keyboardStep, ArrowRight: -keyboardStep }[event.key]
                        if (step === undefined) return
                        event.preventDefault()
                        setDetailsShare(share => clampShare(share + step))
                    }}
                    sx={{
                        flexShrink: 0,
                        width: 6,
                        position: 'relative',
                        zIndex: 1,
                        cursor: 'col-resize',
                        bgcolor: 'divider',
                        touchAction: 'none',
                        '&:hover, &:focus-visible, &:active': { bgcolor: 'primary.main', outline: 'none' },
                        '&:hover > *, &:focus-visible > *, &:active > *': { borderColor: 'primary.main', color: 'primary.main' },
                    }}
                >
                    <Box
                        sx={{
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            transform: 'translate(-50%, -50%)',
                            display: 'flex',
                            py: 1,
                            bgcolor: 'background.paper',
                            border: 1,
                            borderColor: 'divider',
                            borderRadius: 1,
                            color: 'text.secondary',
                            boxShadow: 1,
                        }}
                    >
                        <DragIndicatorIcon fontSize="small" />
                    </Box>
                </Box>
            )}
            {selectedCorps && (
                <Box
                    sx={{
                        width: `${detailsShare * 100}%`,
                        minWidth: minPaneWidth,
                        height: '100%',
                        overflowY: 'auto',
                    }}
                >
                    <CorpsDetails corps={selectedCorps} onClose={() => setSelectedCorps(null)} />
                </Box>
            )}
        </Box>
    )
}
