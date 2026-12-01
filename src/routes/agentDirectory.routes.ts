import { Router } from "express"
import { agentDirectoryController } from "../controllers/agentDirectory.controller.js"

const router = Router()

/**
 * @swagger
 * /api/agents:
 *   get:
 *     summary: The agents who work in an area, for the Find Agents page
 *     description: >
 *       Public: no login is needed. The agents whose account can be used (a published profile of an active agent account that is not deleted) and who work in the area, by name. An agent works where the agency works: the area is a suburb
 *       or a postcode of the agency, with the same rules as for the list of agencies (four digits are a postcode;
 *       any other text of at least two letters is the beginning of the name of a suburb). With agencyId only the
 *       agents of that agency are returned. Only the public professional profile is returned: the name, the
 *       bio, the picture, the website and the agency. No e-mail, phone, license number or anything of the account.
 *     tags:
 *       - Agents
 *     parameters:
 *       - in: query
 *         name: area
 *         required: true
 *         schema:
 *           type: string
 *           minLength: 2
 *           maxLength: 100
 *       - in: query
 *         name: agencyId
 *         schema:
 *           type: integer
 *           minimum: 1
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: pageSize
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 20
 *     responses:
 *       200:
 *         description: Returned as { agents, total, page, pageSize }; an area with no agent gives an empty list
 *       400:
 *         description: A missing or invalid area, agencyId, page or pageSize
 */
router.get("/", agentDirectoryController.list)

export default router
