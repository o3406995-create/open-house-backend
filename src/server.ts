import "./lib/loadEnv.js"
import { app } from "./app.js"
import { DEFAULT_PORT } from "./constants/server.js"
import { remindersInProcessEnabled, startReminderScheduler } from "./jobs/reminderScheduler.js"

const PORT = Number(process.env.PORT ?? DEFAULT_PORT)

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
  console.log(`API docs available at http://localhost:${PORT}/api-docs`)

  if (remindersInProcessEnabled()) {
    startReminderScheduler()
    console.log("Reminders are written by this server once an hour")
  }
})
