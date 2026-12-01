import { useEffect, useMemo, useState } from "react";
import Box from '@mui/material/Box'
import Autocomplete from '@mui/material/Autocomplete'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import CorpsMap, { type Coverage } from "../components/map/CorpsMap.tsx";
import { reachColour } from "../components/map/reachColour.ts";
import CorpsDetails, { type Corps } from "../components/map/CorpsDetails.tsx";

/**
 * Map of the region's corps, beside the details of the selected one when there is one
 */
export default function MapPage({ region }: { region: string }) {
    const [chosenCorps, setSelectedCorps] = useState<Corps | null>(null);
    const [allCorps, setAllCorps] = useState<Corps[]>([])
    const corpsData = useMemo(() => allCorps.filter(c => c.region === region), [allCorps, region])
    const selectedCorps = chosenCorps?.region === region ? chosenCorps : null
    const [showCoverage, setShowCoverage] = useState(false)
    const [coverage, setCoverage] = useState<Coverage | null>(null)
    // Stats NZ data covers New Zealand only
    const coverageAvailable = region === 'New Zealand'
    const shownCoverage = showCoverage && coverageAvailable ? coverage : null
    // Towns with a corps, the most people per corps first
    const towns = useMemo(
        () => (coverage?.towns ?? []).filter(town => town.corps > 0).toSorted((a, b) => b.population / b.corps - a.population / a.corps),
        [coverage]
    )

    useEffect(() => {
        if (!showCoverage || coverage) return
        const fetchCoverage = async () => {
            try {
                const response = await fetch('/api/coverage')
                if (response.ok) {
                    setCoverage(await response.json())
                }
            } catch {
                console.error('Failed to fetch coverage')
            }
        }
        void fetchCoverage()
    }, [showCoverage, coverage])

    useEffect(() => {
        const fetchCorpsData = async () => {
            try {
                const response = await fetch('/api/corps')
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
            <Box sx={{ flex: 1, height: '100%', position: 'relative' }}>
                <CorpsMap corpsData={corpsData} selectedCorps={selectedCorps} onCorpsSelect={setSelectedCorps} coverage={shownCoverage} />
                {coverageAvailable && (
                    <Paper
                        elevation={3}
                        sx={{ position: 'absolute', bottom: 24, left: 10, zIndex: 1000, p: 1.5, maxWidth: 420, maxHeight: '50%', overflowY: 'auto' }}
                    >
                        <FormControlLabel
                            control={<Switch checked={showCoverage} onChange={(_, checked) => setShowCoverage(checked)} />}
                            label="Coverage"
                        />
                        {shownCoverage && (
                            <>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                                    <Typography variant="caption">Reached:</Typography>
                                    {[0, 0.25, 0.5, 0.75, 1].map(reach => (
                                        <Box key={reach} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: reachColour(reach) }} />
                                            <Typography variant="caption">{reach * 100}%</Typography>
                                        </Box>
                                    ))}
                                </Box>
                                <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>
                                    Each dot is an area, sized by population and coloured by how much of it its nearest corps reaches: everyone in the corps' own area, then the share of New Zealanders who travel that far to work (2023 Census), or none once fewer than half do.
                                </Typography>
                                <Table size="small">
                                    <TableHead>
                                        <TableRow>
                                            <TableCell>Town ({shownCoverage.year})</TableCell>
                                            <TableCell align="right">People</TableCell>
                                            <TableCell align="right">Corps</TableCell>
                                            <TableCell align="right">People per corps</TableCell>
                                            <TableCell align="right">Reached</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {towns.map(town => (
                                            <TableRow key={town.name}>
                                                <TableCell>{town.name}</TableCell>
                                                <TableCell align="right">{town.population.toLocaleString('en-NZ')}</TableCell>
                                                <TableCell align="right">{town.corps}</TableCell>
                                                <TableCell align="right">{Math.round(town.population / town.corps).toLocaleString('en-NZ')}</TableCell>
                                                <TableCell align="right">{Math.round(town.reached / town.population * 100)}%</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </>
                        )}
                    </Paper>
                )}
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
                    sx={{
                        flex: 3,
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
