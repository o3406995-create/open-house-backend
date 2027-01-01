import { Router } from "express"
import { requireJsonBody } from "../middleware/requireJsonBody.middleware.js"
import { contactController } from "../controllers/contact.controller.js"

const router = Router()

/**
 * @swagger
 * /api/contact:
 *   post:
 *     summary: Send a message to the owner of Open House (Contact Us)
 *     description: >
 *       Public. It sends one email to the address in CONTACT_EMAIL_TO, with the address of the visitor as the
 *       address of the reply. At most 10 messages are sent in an hour, for all visitors together.
 *     tags:
 *       - Contact
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - email
 *               - message
 *             properties:
 *               name:
 *                 type: string
 *                 maxLength: 100
 *                 example: Test User
 *               email:
 *                 type: string
 *                 format: email
 *                 example: test@example.com
 *               message:
 *                 type: string
 *                 maxLength: 2000
 *                 example: I would like to know more about this service.
 *     responses:
 *       200:
 *         description: The message was sent
 *       400:
 *         description: Validation failed
 *       429:
 *         description: Too many messages were sent lately
 *       502:
 *         description: The email service did not take the email
 *       503:
 *         description: The page cannot receive messages (no CONTACT_EMAIL_TO on the server)
 */
router.post("/", requireJsonBody, contactController.send)

export default router
