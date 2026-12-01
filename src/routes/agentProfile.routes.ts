import { Router } from "express"
import { agentProfileController } from "../controllers/agentProfile.controller.js"

const router = Router()

/**
 * @swagger
 * /api/agents/{id}:
 *   get:
 *     summary: The public profile of one agent
 *     description: >
 *       Public: no login is needed. The profile of an agent whose account can be used (a published profile of an active agent account that is not deleted): the name, the bio, the picture, the website, the license number, the phone of the agent and
 *       the details of the agency (address, phone, e-mail, website). Never the e-mail of the account: it is the
 *       login. An id that does not exist, an account that is disabled or deleted and an account that is not an
 *       agent all answer the same 404.
 *     tags:
 *       - Agents
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1
 *         description: The id of the agent (agentId in the list of agents)
 *     responses:
 *       200:
 *         description: Returned as { agent }
 *       400:
 *         description: The id is not a positive integer
 *       404:
 *         description: Agent not found
 */
router.get("/:id", agentProfileController.get)

export default router
