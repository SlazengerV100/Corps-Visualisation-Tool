import { createApp, createAuthenticator, createInsights, createPhotoSource } from './app.ts'

/**
 * Main server entry point
 */
async function startServer() {
    try {
        // Load every source once, accepting traffic meanwhile so the frontend can show that it is starting up
        const authenticator = createAuthenticator(process.env.AUTH_PROVIDER)
        const insights = createInsights(process.env.DATA_FOLDER)

        // Create Express app
        const app = createApp(insights, authenticator, process.env.STATIC_FOLDER, createPhotoSource(process.env.AUTH_PROVIDER, process.env), process.env.ENVIRONMENT_LABEL)

        // Start server
        const PORT = process.env.PORT || 8080
        const server = app.listen(PORT, () => {
            console.log(`Server running on http://localhost:${PORT}`)
        })
        
        // Handle server errors
        server.on('error', (error) => {
            console.error('Server error:', error)
            process.exit(1)
        })
        
        // Graceful shutdown
        process.on('SIGTERM', () => {
            console.log('SIGTERM received, shutting down gracefully')
            server.close(() => {
                console.log('Server closed')
                process.exit(0)
            })
        })
        
        process.on('SIGINT', () => {
            console.log('SIGINT received, shutting down gracefully')
            server.close(() => {
                console.log('Server closed')
                process.exit(0)
            })
        })

        await insights
        console.log('Data loaded')
    } catch (error) {
        console.error('Failed to start server:', error)
        process.exit(1)
    }
}

void startServer()
