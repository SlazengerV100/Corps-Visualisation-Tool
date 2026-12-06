import '@fontsource/fira-sans/300.css'
import '@fontsource/fira-sans/400.css'
import '@fontsource/fira-sans/700.css'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import Box from '@mui/material/Box'
import Toolbar from '@mui/material/Toolbar'
import { useEffect, useState } from 'react'
import AppBar, { type Account } from './components/common/AppBar.tsx'
import OverviewPage from './pages/OverviewPage.tsx'
import MapPage from './pages/MapPage.tsx'
import StartingPage from './pages/StartingPage.tsx'
import { apiFetch } from './api.ts'

const theme = createTheme({
    typography: {
        fontFamily: '"Fira Sans", sans-serif'
    }
})

const openingRegion = 'New Zealand'

const statusPollMilliseconds = 2000

interface Status {
    starting: boolean
    environmentLabel?: string
}

function App() {
    const [region, setRegion] = useState(openingRegion)
    const [regions, setRegions] = useState<string[]>([openingRegion])
    const [account, setAccount] = useState<Account | null>()
    const [status, setStatus] = useState<Status>()
    const ready = status?.starting === false

    useEffect(() => {
        let active = true
        let timer: ReturnType<typeof setTimeout> | undefined
        const fetchStatus = async () => {
            try {
                const response = await apiFetch('/api/status')
                if (!active) {
                    return
                }
                if (!response.ok) {
                    setStatus({ starting: false })
                    return
                }
                const latest: Status = await response.json()
                if (!active) {
                    return
                }
                setStatus(latest)
                if (latest.starting) {
                    timer = setTimeout(() => void fetchStatus(), statusPollMilliseconds)
                }
            } catch {
                console.error('Failed to fetch whether the app has started')
                if (active) {
                    timer = setTimeout(() => void fetchStatus(), statusPollMilliseconds)
                }
            }
        }
        void fetchStatus()
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [])

    useEffect(() => {
        if (!ready) {
            return
        }
        const fetchRegions = async () => {
            try {
                const response = await apiFetch('/api/catalogue')
                if (!response.ok) {
                    return
                }
                const catalogue: { regions: string[] } = await response.json()
                setRegions(catalogue.regions)
            } catch {
                console.error('Failed to fetch regions')
            }
        }
        void fetchRegions()
    }, [ready])

    useEffect(() => {
        const fetchAccount = async () => {
            try {
                const response = await apiFetch('/api/me')
                if (!response.ok) {
                    setAccount(null)
                    return
                }
                setAccount(await response.json())
            } catch {
                console.error('Failed to fetch the signed-in user')
                setAccount(null)
            }
        }
        void fetchAccount()
    }, [])

    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />
            <style>
                {`
                    html, body {
                        margin: 0;
                        padding: 0;
                        height: 100%;
                        overflow: hidden;
                    }
                    #root {
                        height: 100%;
                        overflow: hidden;
                    }
                `}
            </style>
            <Box sx={{ 
                display: 'flex', 
                flexDirection: 'column', 
                height: '100vh',
                overflow: 'hidden' // Prevent any scrollbars on the main container
            }}>
                {status?.starting && <StartingPage environmentLabel={status.environmentLabel} />}
                {ready && (
                    <Router>
                        <AppBar region={region} regions={regions} onRegionChange={setRegion} account={account} environmentLabel={status.environmentLabel} />
                        <Toolbar />
                        <Box sx={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
                            <Routes>
                                <Route path="/" element={<OverviewPage region={region} />} />
                                <Route path="/map" element={<MapPage region={region} />} />
                            </Routes>
                        </Box>
                    </Router>
                )}
            </Box>
        </ThemeProvider>
    )
}

export default App
