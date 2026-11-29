import { Router } from "express"
import { agentAnalyticsController } from "../controllers/agentAnalytics.controller.js"
import { requireAuth } from "../middleware/auth.middleware.js"
import { requireAgent } from "../middleware/requireRole.middleware.js"

const router = Router()

/**
 * @swagger
 * /api/agent/my-properties/{trackedId}/analytics:
 *   get:
 *     summary: The figures of a tracked property
 *     description: >
 *       AGENT accounts only. How many users saved the property and how many different users added one of
 *       its open houses to My Open Houses, in the period and all time, with the open houses still to come
 *       and the ones that finished in the period (each with the number of users who added it). Only
 *       numbers are returned: never a user, a note or any personal information. It is Open House platform
 *       activity, not total market demand, and it counts the records that still exist. A row that does
 *       not exist and a row of another agent answer the same 404. An account that has no agent profile yet
 *       answers 409.
 *     tags:
 *       - Agent
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: trackedId
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1
 *       - in: query
 *         name: period
 *         schema:
 *           type: string
 *           enum: [3m, 6m, 1y]
 *           default: 6m
 *     responses:
 *       200:
 *         description: The figures
 *       400:
 *         description: Invalid trackedId or period
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Only AGENT accounts can see them
 *       404:
 *         description: Tracked property not found
 *       409:
 *         description: The account has no agent profile yet
 */
router.get("/my-properties/:trackedId/analytics", requireAuth, requireAgent, agentAnalyticsController.get)

export default router
