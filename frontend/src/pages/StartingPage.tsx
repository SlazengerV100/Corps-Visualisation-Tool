import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'

export default function StartingPage({ environmentLabel }: { environmentLabel?: string }) {
    return (
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 2, bgcolor: 'grey.100' }}>
            <Paper sx={{ maxWidth: 480, p: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <img
                        src="https://www.salvationarmy.org.nz/wp-content/uploads/2024/06/cropped-cropped-tsa-redshield-icon-512-32x32.png"
                        alt=""
                        style={{ height: 32 }}
                    />
                    <Typography variant="h5" component="h1">
                        Corps Analytics is starting up
                    </Typography>
                </Box>
                <LinearProgress aria-label="Starting up" />
                <Typography>
                    Corps Analytics goes to sleep when nobody has used it for a while, to keep hosting costs down.
                    Waking up and loading the latest corps figures can take a minute or so.
                </Typography>
                <Typography>
                    This page will open the app by itself once it's ready.
                </Typography>
                {environmentLabel && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Chip label={environmentLabel} color="warning" size="small" />
                        <Typography variant="body2" color="text.secondary">
                            This is the {environmentLabel.toLowerCase()} version of Corps Analytics, not the live one.
                        </Typography>
                    </Box>
                )}
            </Paper>
        </Box>
    )
}
