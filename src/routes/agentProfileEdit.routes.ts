import { Router } from "express"
import { requireJsonBody } from "../middleware/requireJsonBody.middleware.js"
import { agentProfileEditController } from "../controllers/agentProfileEdit.controller.js"
import { requireAuth } from "../middleware/auth.middleware.js"
import { requireAgent } from "../middleware/requireRole.middleware.js"

const router = Router()

/**
 * @swagger
 * /api/agent/profile:
 *   get:
 *     summary: The profile of the agent that is logged in
 *     description: >
 *       AGENT accounts only. The whole profile as the agent sees it: the e-mail of the account (the login, read only),
 *       the published switch, the license number, the service areas and the agency. An account that has no agent
 *       profile yet answers 409.
 *     tags:
 *       - Agent
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Returned as { profile }
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Only AGENT accounts have a profile
 *       409:
 *         description: The account has no agent profile yet
 *   put:
 *     summary: Replace the profile of the agent that is logged in
 *     description: >
 *       AGENT accounts only. No approval is needed: the change is public at once (when the profile is published).
 *       Every field of the body must be there, because what is not given is not kept: null (or an empty list) empties
 *       a field. The picture and the website must start with http:// or https://. The service areas are at most 20
 *       suburbs or postcodes, and the same area twice is kept once. The agency stays as it is unless agencyId (an
 *       agency that exists) or agency (a new one, or the one that already has that name in that postcode) is given.
 *       The e-mail of the account (the login) and the license number are not changed here. Answers the profile as it
 *       is afterwards.
 *     tags:
 *       - Agent
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, phone, contactEmail, bio, profileImage, website, serviceAreas, published]
 *             properties:
 *               name:
 *                 type: string
 *               phone:
 *                 type: string
 *                 nullable: true
 *               contactEmail:
 *                 type: string
 *                 nullable: true
 *               bio:
 *                 type: string
 *                 nullable: true
 *                 maxLength: 2000
 *               profileImage:
 *                 type: string
 *                 nullable: true
 *               website:
 *                 type: string
 *                 nullable: true
 *               serviceAreas:
 *                 type: array
 *                 maxItems: 20
 *                 items:
 *                   type: string
 *               published:
 *                 type: boolean
 *               agencyId:
 *                 type: integer
 *               agency:
 *                 type: object
 *     responses:
 *       200:
 *         description: Returned as { profile }
 *       400:
 *         description: A field is missing or not valid
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Only AGENT accounts have a profile
 *       404:
 *         description: The agency that was asked for does not exist
 *       409:
 *         description: The account has no agent profile yet, or the profile was changed at the same time
 */
router.get("/profile", requireAuth, requireAgent, agentProfileEditController.get)
router.put("/profile", requireAuth, requireAgent, requireJsonBody, agentProfileEditController.update)

export default router
