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
import Avatar from '@mui/material/Avatar'
import Chip from '@mui/material/Chip'
import { blueGrey, brown, deepOrange, deepPurple, green, indigo, pink, purple, red, teal } from '@mui/material/colors'
import CloseIcon from '@mui/icons-material/Close'
import CircularProgress from '@mui/material/CircularProgress'
import { useEffect, useState } from 'react'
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
    photo?: string
    links?: { signOut: string, switchAccount: string }
}

// Colours for initials, dark enough for white text, leaving out blue so the avatar stands out on the app bar
const avatarColours = [red, pink, purple, deepPurple, indigo, teal, green, deepOrange, brown, blueGrey].map(c => c[700])

// A spinner while the photo loads, then the photo, or their initials when they have none or it fails to load, on a colour that is always the same for them
function AccountAvatar({ account, size }: { account: Account, size: number }) {
    const [photo, setPhoto] = useState<'loading' | 'loaded' | 'failed'>(account.photo ? 'loading' : 'failed')

    useEffect(() => {
        if (!account.photo) {
            return undefined
        }
        let active = true
        const image = new Image()
        image.addEventListener('load', () => active && setPhoto('loaded'))
        image.addEventListener('error', () => active && setPhoto('failed'))
        image.src = account.photo
        return () => {
            active = false
        }
    }, [account.photo])

    if (photo === 'loading') {
        return <CircularProgress size={size} color="inherit" aria-label="Loading profile photo" />
    }
    const words = account.name.split(/\s+/).filter(Boolean)
    const initials = words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}` : account.name[0]
    const key = account.email ?? account.name
    let hash = 0
    for (const c of key.toLowerCase()) {
        hash = (hash * 31 + c.charCodeAt(0)) >>> 0
    }
    return (
        <Avatar
            src={photo === 'loaded' ? account.photo : undefined}
            alt={account.name}
            sx={{ width: size, height: size, fontSize: size * 0.4, bgcolor: avatarColours[hash % avatarColours.length] }}
        >
            {initials.toUpperCase()}
        </Avatar>
    )
}

export default function ButtonAppBar({ region, regions, onRegionChange, account, environmentLabel }: {
    region: string
    regions: string[]
    onRegionChange: (region: string) => void
    account: Account | null | undefined
    environmentLabel?: string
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
                    {environmentLabel && (
                        <Chip label={environmentLabel} color="warning" size="small" title={`The ${environmentLabel.toLowerCase()} version of Corps Analytics, not the live one`} />
                    )}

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

                    {account === undefined && (
                        <Box sx={{ display: 'flex', p: 0.5 }}>
                            <CircularProgress size={40} color="inherit" aria-label="Loading account" />
                        </Box>
                    )}
                    {account && (
                        <IconButton
                            color="inherit"
                            title={account.name}
                            aria-label={`Signed in as ${account.name}`}
                            aria-haspopup="menu"
                            onClick={e => setAccountMenuAnchor(e.currentTarget)}
                            sx={{ p: 0.5 }}
                        >
                            <AccountAvatar account={account} size={40} />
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
                                <AccountAvatar account={account} size={48} />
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
