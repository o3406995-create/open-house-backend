import { Router } from "express"
import { requireJsonBody } from "../middleware/requireJsonBody.middleware.js"
import { adminController } from "../controllers/admin.controller.js"
import { adminAgentController } from "../controllers/adminAgent.controller.js"
import { adminAccountController } from "../controllers/adminAccount.controller.js"
import { adminAccountUpdateController } from "../controllers/adminAccountUpdate.controller.js"
import { adminAccountDeleteController } from "../controllers/adminAccountDelete.controller.js"
import { requireAuth } from "../middleware/auth.middleware.js"
import { requireAdmin } from "../middleware/requireRole.middleware.js"

const router = Router()

/**
 * @swagger
 * /api/admin/agents:
 *   post:
 *     summary: Create a new AGENT account with its profile
 *     description: >
 *       Admin-only. This is the only way to create an AGENT account; public registration always
 *       assigns USER. The account always comes with a profile in an agency: either one that exists
 *       (agencyId) or a new one (agency), never both. A new agency whose name is already taken in
 *       the same postcode (compared without regard to capitals and spacing) is not made twice: the
 *       existing one is used, and agencyCreated says which happened. Everything is made in one
 *       transaction.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - email
 *               - password
 *               - licenseNumber
 *             properties:
 *               name:
 *                 type: string
 *               email:
 *                 type: string
 *                 format: email
 *               password:
 *                 type: string
 *                 minLength: 8
 *               licenseNumber:
 *                 type: string
 *                 maxLength: 50
 *               agencyId:
 *                 type: integer
 *                 minimum: 1
 *                 description: An agency that exists. Give this or agency.
 *               agency:
 *                 type: object
 *                 description: A new agency. Give this or agencyId.
 *                 required:
 *                   - name
 *                   - suburb
 *                   - state
 *                   - postcode
 *                 properties:
 *                   name:
 *                     type: string
 *                   address:
 *                     type: string
 *                   suburb:
 *                     type: string
 *                   state:
 *                     type: string
 *                     enum: [ACT, NSW, NT, QLD, SA, TAS, VIC, WA]
 *                   postcode:
 *                     type: string
 *                     example: "4000"
 *                   phone:
 *                     type: string
 *                   email:
 *                     type: string
 *                     format: email
 *                   website:
 *                     type: string
 *                     description: A link that starts with https://
 *     responses:
 *       "201":
 *         description: Returned as { user, agentProfile, agencyCreated }
 *       "400":
 *         description: Validation failed
 *       "401":
 *         description: Not authenticated
 *       "403":
 *         description: Not an admin
 *       "404":
 *         description: The agency does not exist
 *       "409":
 *         description: Email already registered
 */
router.post("/agents", requireAuth, requireAdmin, requireJsonBody, adminController.createAgent)

/**
 * @swagger
 * /api/admin/agencies:
 *   get:
 *     summary: List the agencies
 *     description: >
 *       Admin-only. The agencies an admin can choose from when creating an agent, by name, with the
 *       number of agents of each. Whether the search ignores capitals depends on the collation of
 *       the database.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *           maxLength: 100
 *         description: A part of the name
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
 *       "200":
 *         description: Returned as { agencies, total, page, pageSize }
 *       "400":
 *         description: Invalid q, page or pageSize
 *       "401":
 *         description: Not authenticated
 *       "403":
 *         description: Not an admin
 */
router.get("/agencies", requireAuth, requireAdmin, adminController.listAgencies)

/**
 * @swagger
 * /api/admin/agents/{id}:
 *   get:
 *     summary: Read an agent
 *     description: >
 *       Admin-only. The agent by the id of the profile (agentId): the account (the login e-mail and the status), the
 *       license number, the public profile, the areas and the agency. A disabled agent is found too; a deleted account is
 *       not. The password is never read.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1
 *     responses:
 *       "200":
 *         description: Returned as { agent }
 *       "400":
 *         description: The id is not a positive integer
 *       "401":
 *         description: Not authenticated
 *       "403":
 *         description: Not an admin
 *       "404":
 *         description: Agent not found
 *   put:
 *     summary: Change an agent
 *     description: >
 *       Admin-only. Changes only the fields that are given (at least one). The account: name, email (must not belong to
 *       another account), phone, status (ACTIVE or DISABLED; a disabled account cannot log in, and its sessions stop
 *       working). The profile: licenseNumber, contactEmail, bio, profileImage, website, serviceAreas (replaces the whole
 *       list), published, and the agency (agencyId of one that exists, or agency for a new one; never both). The rules of
 *       the profile fields are those of the agent's own PUT /api/agent/profile. The password and the role cannot be
 *       changed here. Answers the agent as it is afterwards. Everything is written in one transaction.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               email:
 *                 type: string
 *                 format: email
 *               phone:
 *                 type: string
 *                 nullable: true
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, DISABLED]
 *               licenseNumber:
 *                 type: string
 *               contactEmail:
 *                 type: string
 *                 nullable: true
 *               bio:
 *                 type: string
 *                 nullable: true
 *               profileImage:
 *                 type: string
 *                 nullable: true
 *               website:
 *                 type: string
 *                 nullable: true
 *               serviceAreas:
 *                 type: array
 *                 items:
 *                   type: string
 *               published:
 *                 type: boolean
 *               agencyId:
 *                 type: integer
 *               agency:
 *                 type: object
 *     responses:
 *       "200":
 *         description: Returned as { agent }
 *       "400":
 *         description: No field was given, or a field is not valid
 *       "401":
 *         description: Not authenticated
 *       "403":
 *         description: Not an admin
 *       "404":
 *         description: The agent, or the agency that was asked for, does not exist
 *       "409":
 *         description: The e-mail belongs to another account, or the agent was changed at the same time
 *   delete:
 *     summary: Delete an agent
 *     description: >
 *       Admin-only. Marks the account of the agent as deleted, the way every account is deleted. The agent cannot log in
 *       any more, its sessions stop working, and it leaves the public directory and the public profile. The profile, the
 *       areas and the tracked properties stay in the tables, but nothing can reach them. The e-mail stays taken. Deleting
 *       an agent twice answers 404 the second time. An admin cannot be deleted here.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1
 *     responses:
 *       "204":
 *         description: Deleted
 *       "400":
 *         description: The id is not a positive integer
 *       "401":
 *         description: Not authenticated
 *       "403":
 *         description: Not an admin
 *       "404":
 *         description: Agent not found
 */
router.get("/agents/:id", requireAuth, requireAdmin, adminAgentController.get)
router.put("/agents/:id", requireAuth, requireAdmin, requireJsonBody, adminAgentController.update)
router.delete("/agents/:id", requireAuth, requireAdmin, adminAgentController.remove)

/**
 * @swagger
 * /api/admin/accounts:
 *   get:
 *     summary: List the accounts
 *     description: >
 *       Admin-only. The accounts of users and agents that are not deleted, newest first, a page at a time. Admin accounts
 *       are never in the list. The search q finds a part of the name or of the e-mail, whatever the capitals. An agent
 *       comes with the id of its profile (agentId) and its agency; every other account has null for both. Disabled
 *       accounts are in the list, and role and status narrow it. The password is never read.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *           maxLength: 100
 *       - in: query
 *         name: role
 *         schema:
 *           type: string
 *           enum: [USER, AGENT]
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [ACTIVE, DISABLED]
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
 *       "200":
 *         description: Returned as { accounts, total, page, pageSize }
 *       "400":
 *         description: Invalid q, role, status, page or pageSize
 *       "401":
 *         description: Not authenticated
 *       "403":
 *         description: Not an admin
 */
router.get("/accounts", requireAuth, requireAdmin, adminAccountController.list)

/**
 * @swagger
 * /api/admin/accounts/{id}:
 *   put:
 *     summary: Change an account
 *     description: >
 *       Admin-only. Changes only the fields that are given (at least one) of the account of a user or an agent, in one
 *       transaction. They are name, email (it must not belong to another account), phone (null empties it) and status
 *       (ACTIVE or DISABLED; a disabled account cannot log in, and its sessions stop working). The id is the id of the account
 *       (userId in the list), not the id of the agent profile. The password and the role cannot be changed here. An admin
 *       cannot be changed (403) and a deleted account is not found (404). Answers the account as an item of the list.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               email:
 *                 type: string
 *                 format: email
 *               phone:
 *                 type: string
 *                 nullable: true
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, DISABLED]
 *     responses:
 *       "200":
 *         description: Returned as { account }
 *       "400":
 *         description: The id is not valid, no field was given, or a field is not valid
 *       "401":
 *         description: Not authenticated
 *       "403":
 *         description: Not an admin, or the account is the account of an admin
 *       "404":
 *         description: Account not found
 *       "409":
 *         description: The e-mail belongs to another account, or the account was changed at the same time
 *   delete:
 *     summary: Delete an account
 *     description: >
 *       Admin-only. Marks the account of a user or an agent as deleted, the way every account is deleted (for an agent it
 *       is the same as DELETE /api/admin/agents/{id}). The account cannot log in any more, its sessions stop working, and
 *       no reminders are sent to it. What is linked to it stays in the tables, but nothing reaches it. The e-mail stays
 *       taken. Deleting an account twice answers 404 the second time. An admin cannot be deleted.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1
 *     responses:
 *       "204":
 *         description: Deleted
 *       "400":
 *         description: The id is not a positive integer
 *       "401":
 *         description: Not authenticated
 *       "403":
 *         description: Not an admin, or the account is the account of an admin
 *       "404":
 *         description: Account not found, or deleted already
 */
router.put("/accounts/:id", requireAuth, requireAdmin, requireJsonBody, adminAccountUpdateController.update)
router.delete("/accounts/:id", requireAuth, requireAdmin, adminAccountDeleteController.remove)

export default router
