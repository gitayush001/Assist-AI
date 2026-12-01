# Assist AI deployment guide (free-plan target)

## GitHub safety
- Commit source code, package files, and `.env.example` files only.
- Never commit `backend/.env`, API keys, MongoDB credentials, JWT secrets, `node_modules`, or `dist`.
- The root `.gitignore` excludes `.env`, `node_modules`, and `dist`.

## Render backend Web Service
- Create a new Web Service from the GitHub repository.
- Root Directory: `backend`
- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`
- Add environment variables from `backend/.env.example` in the Render dashboard.
- Set `CLIENT_ORIGIN` to the exact deployed frontend origin (no trailing slash).
- Set `NODE_ENV` to `production`.
- Render provides `PORT`; the server reads `process.env.PORT`.
- After deployment, verify `https://YOUR-BACKEND.onrender.com/api/health`.

## Render frontend Static Site
- Create a new Static Site from the same GitHub repository.
- Root Directory: `frontend`
- Build Command: `npm install && npm run build`
- Publish Directory: `dist`
- Add build environment variable:
  `VITE_API_URL=https://YOUR-BACKEND.onrender.com/api`
- Trigger a new deploy after changing `VITE_API_URL`.

## MongoDB Atlas
- Use your existing Atlas cluster if it is suitable.
- Add the backend service's outbound access as allowed in Atlas Network Access. For a simple free-plan student demo, `0.0.0.0/0` permits access from anywhere; use a strong database password and least-privilege database user, and understand this is broader network access.
- Put the Atlas connection string only in the Render backend environment variables.

## Admin setup
- If the first admin still needs to be created, temporarily set `ADMIN_SETUP_KEY` on the backend service and call `/api/auth/bootstrap-admin` with the setup header.
- Remove `ADMIN_SETUP_KEY` from Render after creating the admin.
- Never put the setup key or any secret in frontend variables.

## Important
- Free hosting availability, sleep behavior, build limits, and usage limits can change. Check the provider dashboard before confirming a zero-cost deployment.
- Frontend `VITE_*` variables are public at build time. Only put the public backend URL there, never secrets.
