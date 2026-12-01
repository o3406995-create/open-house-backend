import "./lib/loadEnv.js"
import express from "express"
import cors from "cors"
import swaggerUi from "swagger-ui-express"
import swaggerSpec from "./lib/swagger.js"
import authRoutes from "./routes/auth.routes.js"
import { errorHandler } from "./middleware/errorHandler.js"
import cookieParser from "cookie-parser"
import usersRoutes from "./routes/users.routes.js"
import propertyRoutes from "./routes/property.routes.js"
import adminRoutes from "./routes/admin.routes.js"
import agentPropertyRoutes from "./routes/agentProperty.routes.js"
import agentPropertyListRoutes from "./routes/agentPropertyList.routes.js"
import agentPropertyRemoveRoutes from "./routes/agentPropertyRemove.routes.js"
import agentPropertyAnalyticsRoutes from "./routes/agentPropertyAnalytics.routes.js"
import agentProfileEditRoutes from "./routes/agentProfileEdit.routes.js"
import agencyRoutes from "./routes/agency.routes.js"
import agentDirectoryRoutes from "./routes/agentDirectory.routes.js"
import agentProfileRoutes from "./routes/agentProfile.routes.js"
import { DEFAULT_CORS_ORIGIN, DEFAULT_PORT } from "./constants/server.js"
import savedPropertyRoutes from "./routes/savedProperty.routes.js"
import myOpenHouseRoutes from "./routes/myOpenHouse.routes.js"
import noteRoutes from "./routes/note.routes.js"
import notificationRoutes from "./routes/notification.routes.js"
import internalJobsRoutes from "./routes/internalJobs.routes.js"

const app = express()
const PORT = Number(process.env.PORT ?? DEFAULT_PORT)

const allowedOrigins = (process.env.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
)

app.use(express.json())
app.use(cookieParser())

app.get("/", (req, res) => {
  res.send("OpenHouse backend is running")
})

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec))

app.use("/api/auth", authRoutes)

app.use("/api/users", usersRoutes)

app.use("/api/properties", propertyRoutes)

app.use("/api/saved-properties", savedPropertyRoutes)

app.use("/api/my-open-houses", myOpenHouseRoutes)

app.use("/api/notes", noteRoutes)

app.use("/api/notifications", notificationRoutes)

app.use("/api/internal/jobs", internalJobsRoutes)

app.use("/api/admin", adminRoutes)

app.use("/api/agent", agentPropertyRoutes)
app.use("/api/agent", agentPropertyListRoutes)
app.use("/api/agent", agentPropertyRemoveRoutes)
app.use("/api/agent", agentPropertyAnalyticsRoutes)
app.use("/api/agent", agentProfileEditRoutes)

app.use("/api/agencies", agencyRoutes)
app.use("/api/agents", agentDirectoryRoutes)
app.use("/api/agents", agentProfileRoutes)

app.use(errorHandler)

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
  console.log(`API docs available at http://localhost:${PORT}/api-docs`)
})
