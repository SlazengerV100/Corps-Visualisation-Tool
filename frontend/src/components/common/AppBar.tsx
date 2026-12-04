import AppBar from '@mui/material/AppBar'
import Box from '@mui/material/Box'
import Toolbar from '@mui/material/Toolbar'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import Menu from '@mui/material/Menu'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import AccountCircleIcon from '@mui/icons-material/AccountCircle'
import CloseIcon from '@mui/icons-material/Close'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTheme, type SxProps, type Theme } from '@mui/material/styles'

// Navigation button style using MUI theme
const navButtonSx = (active: boolean): SxProps<Theme> => theme => ({
    fontFamily: 'inherit',
    border: active 
        ? `1px solid ${theme.palette.common.white}` // Full opacity white border
        : '1px solid transparent',
    borderRadius: theme.shape.borderRadius,
    transition: theme.transitions.create(['border-color', 'background-color'], {
        duration: theme.transitions.duration.short
    }),
    '&:hover': {
        backgroundColor: theme.palette.action.hover
    },
    '&:active': {
        backgroundColor: theme.palette.action.selected,
        borderColor: theme.palette.common.white
    }
})

export interface Account {
    name: string
    email?: string
    links?: { signOut: string, switchAccount: string }
}

export default function ButtonAppBar({ region, regions, onRegionChange, account }: {
    region: string
    regions: string[]
    onRegionChange: (region: string) => void
    account?: Account
}) {
    const location = useLocation()
    const theme = useTheme()
    const isActive = (path: string) => location.pathname === path
    const [accountMenuAnchor, setAccountMenuAnchor] = useState<HTMLElement | null>(null)

    return (
        <Box>
            <AppBar sx={{ backgroundColor: theme.palette.primary.main }}>
                <Toolbar sx={{ display: 'flex', gap: 2 }}>
                    <img
                        src="https://www.salvationarmy.org.nz/wp-content/uploads/2024/06/cropped-cropped-tsa-redshield-icon-512-32x32.png"
                        alt="Corps Analytics Logo"
                        style={{
                            height: 32,
                            marginRight: 16,
                        }}
                        color={theme.palette.primary.main}
                    />
                    <Typography variant="h6" component="div">
                        Corps Analytics
                    </Typography>

                    <Box sx={{ display: 'flex', gap: 1, ml: 2 }}>
                        <Button
                            component={Link}
                            to="/"
                            color="inherit"
                            variant="text"
                            sx={navButtonSx(isActive('/'))}
                        >
                            Overview
                        </Button>
                        <Button
                            component={Link}
                            to="/map"
                            color="inherit"
                            variant="text"
                            sx={navButtonSx(isActive('/map'))}
                        >
                            Map
                        </Button>
                    </Box>

                    <Select
                        value={region}
                        onChange={e => onRegionChange(e.target.value)}
                        variant="standard"
                        disableUnderline
                        inputProps={{ 'aria-label': 'Region' }}
                        sx={{ ml: 'auto', color: 'inherit', fontFamily: 'inherit', '& .MuiSvgIcon-root': { color: 'inherit' } }}
                    >
                        {regions.map(r => <MenuItem key={r} value={r}>{r}</MenuItem>)}
                    </Select>

                    {account && (
                        <IconButton
                            color="inherit"
                            title={account.name}
                            aria-label={`Signed in as ${account.name}`}
                            aria-haspopup="menu"
                            onClick={e => setAccountMenuAnchor(e.currentTarget)}
                            sx={{ p: 0.5 }}
                        >
                            <AccountCircleIcon sx={{ fontSize: 40 }} />
                        </IconButton>
                    )}
                    {account && (
                        <Menu
                            anchorEl={accountMenuAnchor}
                            open={accountMenuAnchor !== null}
                            onClose={() => setAccountMenuAnchor(null)}
                            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                        >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pl: 2, pr: 5, py: 1, position: 'relative' }}>
                                <AccountCircleIcon color="action" sx={{ fontSize: 48 }} />
                                <Box>
                                    <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>{account.name}</Typography>
                                    {account.email && <Typography variant="body2" color="text.secondary">{account.email}</Typography>}
                                </Box>
                                <IconButton
                                    size="small"
                                    aria-label="Close"
                                    onClick={() => setAccountMenuAnchor(null)}
                                    sx={{ position: 'absolute', top: 0, right: 4 }}
                                >
                                    <CloseIcon fontSize="small" />
                                </IconButton>
                            </Box>
                            {account.links && <Divider />}
                            {account.links && <MenuItem component="a" href={account.links.switchAccount}>Switch account</MenuItem>}
                            {account.links && <MenuItem component="a" href={account.links.signOut}>Sign out</MenuItem>}
                        </Menu>
                    )}
                </Toolbar>
            </AppBar>
        </Box>
    )
}
