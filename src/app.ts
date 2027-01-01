import "./lib/loadEnv.js"
import express from "express"
import cors from "cors"
import swaggerUi from "swagger-ui-express"
import swaggerSpec from "./lib/swagger.js"
import authRoutes from "./routes/auth.routes.js"
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js"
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
import { DEFAULT_CORS_ORIGIN } from "./constants/server.js"
import { JSON_BODY_LIMIT } from "./constants/errors.js"
import savedPropertyRoutes from "./routes/savedProperty.routes.js"
import myOpenHouseRoutes from "./routes/myOpenHouse.routes.js"
import noteRoutes from "./routes/note.routes.js"
import notificationRoutes from "./routes/notification.routes.js"
import internalJobsRoutes from "./routes/internalJobs.routes.js"
import contactRoutes from "./routes/contact.routes.js"

// The application, built and not listening: server.ts listens, and the tests use this one
export const app = express()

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

app.use(express.json({ limit: JSON_BODY_LIMIT }))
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

app.use("/api/contact", contactRoutes)

app.use("/api/admin", adminRoutes)

app.use("/api/agent", agentPropertyRoutes)
app.use("/api/agent", agentPropertyListRoutes)
app.use("/api/agent", agentPropertyRemoveRoutes)
app.use("/api/agent", agentPropertyAnalyticsRoutes)
app.use("/api/agent", agentProfileEditRoutes)

app.use("/api/agencies", agencyRoutes)
app.use("/api/agents", agentDirectoryRoutes)
app.use("/api/agents", agentProfileRoutes)

// What no route answered: a path that does not exist answers in JSON like everything else, then the errors
app.use(notFoundHandler)
app.use(errorHandler)
