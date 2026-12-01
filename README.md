# AI Customer Chatbot Support App (MERN)

A starter MERN application with customer authentication, a product catalogue, conversations, support tickets, and an AI customer-support service.

## Requirements
- Node.js LTS and npm
- MongoDB local instance or MongoDB Atlas connection string
- Optional: Google Gemini API key and/or Groq API key

## Setup

1. Extract the ZIP and open the `ai-customer-chatbot` folder in VS Code.
2. Install dependencies from the project root:

   ```bash
   npm install
   npm run install:all
   ```

3. Copy `backend/.env.example` to `backend/.env`.
4. Set `MONGODB_URI` and replace `JWT_SECRET` with a long random secret.
5. Configure AI providers as desired:
   - `GEMINI_API_KEY` + `GEMINI_MODEL` for primary Gemini responses.
   - `GROQ_API_KEY` + `GROQ_MODEL` for automatic fallback when Gemini is unavailable.
   - You can configure either provider or both. If neither is configured, or both providers fail, the chatbot uses catalogue-based demo mode.
6. Start MongoDB, then run from the project root:

   ```bash
   npm run dev
   ```

7. Open <http://localhost:5173>. The backend health endpoint is <http://localhost:5000/api/health>.

## AI provider fallback order

1. **Gemini** is attempted first. Temporary network, rate-limit, and server errors are retried once.
2. If Gemini is not configured or still fails, **Groq** is attempted.
3. If Groq is not configured or fails, the application returns a deterministic **demo-mode** response based on the product catalogue.

The provider keys must remain in `backend/.env`; never put them in frontend code or commit `.env` to GitHub. The `.env.example` file contains placeholders only.

Groq model IDs can change. Check the current model list at <https://console.groq.com/docs/models> and update `GROQ_MODEL` if your account does not have access to the configured model. Gemini model availability can also depend on API access; check <https://ai.google.dev/gemini-api/docs/models>.

## Notes
- Demo mode is not an AI-generated answer; it only returns matching or sample catalogue items.
- Order lookup, real payments, and refunds are not implemented in this starter project.
- Use sample data for demonstrations and test authorization before using real customer information.

## Assist AI - Phase 1 backend foundation

### Requirements
- Node.js 20 or newer
- MongoDB Atlas or local MongoDB
- npm

### Install dependencies
From the project root:

```bash
npm run install:all
```

### Configure the backend
1. Open `backend` and copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to your MongoDB connection string.
3. Set `JWT_SECRET` to a long random secret (at least 32 characters).
4. Set `CLIENT_ORIGIN=http://localhost:5173` for local Vite development.
5. Set `ADMIN_SETUP_KEY` to a one-time random secret of at least 24 characters.
6. Add your Gemini and/or Groq API key if you want live AI responses.

Never commit `.env` or share it in screenshots. The `.gitignore` excludes environment files.

### Run the application
From the project root:

```bash
npm run dev
```

Backend health check: `http://localhost:5000/api/health`
Frontend: `http://localhost:5173`

### Create the first administrator (one time)
Start the backend, then run this PowerShell command with your own values:

```powershell
$headers = @{ 'x-admin-setup-key' = 'YOUR_ADMIN_SETUP_KEY' }
$body = @{
  name = 'Assist AI Admin'
  email = 'admin@example.com'
  password = 'Use-A-Strong-Unique-Password-Here'
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'http://localhost:5000/api/auth/bootstrap-admin' -Headers $headers -ContentType 'application/json' -Body $body
```

After the first administrator is created, remove `ADMIN_SETUP_KEY` from `backend/.env` and restart the backend. The bootstrap endpoint also refuses to create another administrator once one exists. Public registration always creates a customer account; clients cannot choose their role.

### Phase 1 changes
- Added Helmet security headers and authentication endpoint rate limiting.
- Added strict CORS origin configuration and centralized API error handling.
- Added JWT claim validation and admin role middleware.
- Added safe customer registration and one-time protected administrator bootstrap.
- Added `/api/auth/me` to retrieve the currently authenticated account.
- Added MongoDB connection checks and a health endpoint that reports database status.
- Added input validation and safer product search handling.

The existing chat, product and ticket APIs are retained as the baseline. Order tracking and full conversation management are planned for the next implementation phases; they are not claimed to be complete in Phase 1.

## Phase 2: MongoDB-backed order management

### Customer endpoints
- `GET /api/orders` — lists only the signed-in customer's orders.
- `GET /api/orders/:orderNumber` — returns one order only when it belongs to the signed-in customer.

Send `Authorization: Bearer <customer-token>` with both requests.

### Admin endpoints
- `GET /api/admin/orders` — lists orders and customer details.
- `POST /api/admin/orders` — creates an order for an existing customer using current MongoDB product prices.
- `PATCH /api/admin/orders/:id/status` — updates shipment status and appends a tracking event.

Send `Authorization: Bearer <admin-token>` with admin requests.

### Create an order (admin)
```json
{
  "customerId": "CUSTOMER_MONGODB_OBJECT_ID",
  "items": [
    { "productId": "PRODUCT_MONGODB_OBJECT_ID", "quantity": 2 }
  ],
  "shippingFee": 50,
  "estimatedDelivery": "2026-12-02T12:00:00.000Z",
  "shippingAddress": {
    "recipient": "Demo Customer",
    "phone": "9999999999",
    "addressLine": "10 Demo Street",
    "city": "Saharanpur",
    "state": "Uttar Pradesh",
    "postalCode": "247001",
    "country": "India"
  }
}
```
The backend calculates item prices from the product catalogue; it does not trust prices supplied by the browser.

### Update order tracking (admin)
```json
{
  "status": "shipped",
  "description": "Package handed over to the carrier.",
  "location": "Delhi sorting facility",
  "trackingNumber": "DEMO-TRACK-10025",
  "carrier": "Demo Carrier",
  "estimatedDelivery": "2026-12-02T12:00:00.000Z"
}
```
Supported statuses: `pending`, `confirmed`, `processing`, `shipped`, `out_for_delivery`, `delivered`, `cancelled`.

This phase provides database-backed tracking events entered by an administrator. It is not live carrier tracking; that requires a carrier API integration and credentials.
