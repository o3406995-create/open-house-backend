import { Router } from "express"
import { agencyDirectoryController } from "../controllers/agencyDirectory.controller.js"

const router = Router()

/**
 * @swagger
 * /api/agencies:
 *   get:
 *     summary: The agencies in an area, for the Find Agents page
 *     description: >
 *       Public: no login is needed. The agencies that have at least one agent whose account can be used
 *       (a published profile of an active agent account that is not deleted), in the area, by name. The area is a suburb or a
 *       postcode: four digits are a postcode, which must be the same; any other text of at least two
 *       letters is the beginning of the name of a suburb (capitals and extra spaces do not matter). Only
 *       the details of the agency are returned and the number of its agents: nothing about an agent.
 *     tags:
 *       - Agencies
 *     parameters:
 *       - in: query
 *         name: area
 *         required: true
 *         schema:
 *           type: string
 *           minLength: 2
 *           maxLength: 100
 *         description: A suburb (or its beginning) or a postcode of four digits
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
 *         description: Returned as { agencies, total, page, pageSize }; an area with no agency gives an empty list
 *       400:
 *         description: A missing or invalid area, page or pageSize
 */
router.get("/", agencyDirectoryController.list)

export default router
