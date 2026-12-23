# X-sparkFinal — Smart Traffic Simulator

An interactive four-way traffic simulator with Fixed-Time, Dynamic Adaptive, and ML-Assisted signal controllers. The simulation and user-managed records run in the browser. The independent Express API provides a health check and Ridge Regression traffic prediction, trained from the real simulation engine.

## Project layout

- `frontend/` — React + Vite application and simulation engine.
- `backend/` — independent Node.js + Express health and ML API.
- Browser history, timing presets, comparisons, custom environments, and recent forecasts are stored in that browser's localStorage. They are not uploaded or synchronized, and clearing browser site data removes them.
- The Railway API keeps its trained model and prediction list in process memory; they reset when the service restarts. No database or server-side user data is used.

Node.js 22.x and npm 10+ are recommended.

## Run locally

In separate terminals, from the project root:

```powershell
Copy-Item frontend\.env.example frontend\.env
Copy-Item backend\.env.example backend\.env
cd backend
npm.cmd install
npm.cmd start
```

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open the Vite URL printed in the frontend terminal (normally `http://localhost:5173`). Configure the frontend API through `frontend/.env`:

```dotenv
VITE_API_URL=http://localhost:3001
```

The simulation, history, presets, comparisons, and custom environments work locally without the backend. The backend is required only for ML model training and predictions. API connection errors are reported in the UI; local simulation and browser-stored data remain available.

## Tests and production build

```powershell
cd frontend
npm.cmd ci
npm.cmd test
npm.cmd run build
```

```powershell
cd backend
npm.cmd ci
npm.cmd test
npm.cmd start
```

The API health endpoint is `GET /api/health`. ML endpoints are `GET /api/ml/status`, `POST /api/ml/train`, `POST /api/ml/predict`, and `GET /api/ml/predictions`.

## Deploy the frontend to Vercel

1. In Vercel, choose **Add New → Project** and import `Bharath0138/X-sparkFinal` from GitHub.
2. Keep the project **Root Directory** at the repository root (`.`). The root `vercel.json` installs and builds only the frontend and publishes `frontend/dist`; the Express API remains a separate Railway service.
3. Click **Deploy**. Vercel will generate the frontend website URL when the deployment completes.
4. After the backend is deployed to Railway, add `VITE_API_URL` in the Vercel project's **Settings → Environment Variables**, using the Railway public service URL. The client adds `/api` automatically. Do not enter a placeholder or invented production URL.
5. Redeploy after adding or changing the environment variable.

Until `VITE_API_URL` is configured, the frontend simulation and localStorage features work; ML API actions report that the backend URL is not configured.

## Deploy the backend to Railway

1. Create a new Railway service from the copied project repository.
2. Leave the service **Root Directory** at the repository root so the backend can include the shared traffic simulation engine during model training.
3. Use `npm --prefix backend ci` as the build command and `npm --prefix backend start` as the start command; `railway.json` declares these commands and the API health check.
4. Add `CORS_ORIGIN` containing the exact Vercel website origin (scheme + host, no path), e.g. `https://<your-vercel-domain>`. For multiple approved frontend origins, separate them with commas. Do not use `*` for a public production service.
5. Generate a Railway public domain and verify `https://<your-railway-domain>/api/health` returns `{"status":"ok",...}`.
6. Set Vercel's `VITE_API_URL` to `https://<your-railway-domain>` and redeploy the frontend.

The API listens on `0.0.0.0` and uses Railway's `PORT` environment variable, with port `3001` as the local fallback. No deployment is performed by this project.
