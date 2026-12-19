# P2P Medical demo

> [!WARNING]
> **Demo only. Use fictional names and synthetic files.** Never upload patient records or clinical files. Anyone can choose the doctor role. The demo cannot verify medical credentials or provide a clinical audit record.

P2P Medical demonstrates how two BRC-100 wallets can share an encrypted file. A sender chooses a recipient, the recipient decrypts the sample in their browser, and both can see the views reported to the demo server.

[Start locally](#start-with-docker) · [Try both roles](#try-the-demo) · [Configure a deployment](#configuration) · [Upgrade from v1](#upgrading-from-v1) · [Run the tests](#testing)

## What changed in v2.0.0

- A guided preview works without a wallet. The interactive flow includes a sample PNG, a review step, a delivery receipt and a separate view history.
- Testnet and Mainnet run side by side. Each network has its own directory, inbox and audit history.
- Wallet-signed sessions protect access to the API. New shares use recipient encryption, signed file details and expiry checks.
- The frontend image serves the compiled site and proxies the API through Nginx. Deploy both images together using the [upgrade steps](#upgrading-from-v1).

## Try the demo

Choose **Preview demo** on the home page to explore a sample transfer without a wallet. The preview is illustrative and sends nothing. Select **View setup guide** for wallet options.

For an interactive transfer, use two separate BRC-100 wallet identities. Open a compatible wallet such as [BSV Desktop](https://desktop.bsvb.tech) on the same device, or open the site inside a compatible wallet browser.

Choose a network on the home page and set both wallets to that network. The app checks the wallet’s network when you connect.

| Network | Sign-in and sharing via the demo server | Optional public proof and external storage |
| --- | --- | --- |
| **Testnet** (default) | Free | Uses test funds |
| **Mainnet** (explicit selection) | Free | **Uses real BSV** |

A proof costs one satoshi plus the wallet fee. External storage providers set their own prices. Approving a payment in the app can authorise an immediate payment if your wallet already has permission.

To switch networks, log out, change the network in your wallet and select the same one in the demo. Logging out keeps your selection in this tab so you can try the other role. Reloading the page resets the selection to Testnet.

### Send and open a sample

1. Open [http://localhost:3000](http://localhost:3000) after starting the app below. Connect the recipient wallet, approve its sign-in challenge and register a fictional doctor. Signed-in users on this network can find the alias and public key in the directory.
2. Log out. Switch to the sender wallet, connect and register a fictional patient. With two devices or browser profiles, use an HTTPS deployment configured for that origin.
3. Search for the doctor by alias or full public key. Verify the complete key with the other person. Roles are self-declared.
4. Choose **Use sample PNG** or select a synthetic JPEG, PNG or PDF up to 10 MiB. Review the destinations, requested retention and recipient. Confirm and choose **Encrypt & share**.
5. A saved receipt means the demo inbox has the share. External notification and public proof are separate, optional actions. Review the network, amount and wallet fee before allowing any transaction.
6. Return to the recipient wallet, refresh **Inbox**, choose **View details** and select **Decrypt file**. The app reports a view to the server. A failed report is shown with a retry option. Use **Audit** to reopen viewed shares or check reports.

## Start with Docker

Use Docker Compose 2.23.1 or later with inline config support.

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000) and choose **Preview demo** or [connect two wallets](#send-and-open-a-sample). Check [the health endpoint](http://localhost:3000/api/health) to confirm the API is reachable and see which networks are enabled.

Only the frontend is published, on host loopback port 3000. Nginx serves the compiled app and forwards same-origin API requests to Express. MongoDB runs on a private network with authentication. The initialiser creates a restricted database account and writes the connection URI to a separate credential volume. Keep that volume and the data volume together. Use `docker compose down` to stop the stack without removing the volumes.

To choose a different local port, set `FRONTEND_PORT` before starting Compose. For a reverse proxy, configure `APP_ORIGIN` to the exact public HTTPS origin, including any non-standard port. Do not expose MongoDB, the backend or a Vite development server to the network.

## Start without Docker

The release builds and CI use Node.js 24.24.0. Use npm and a local MongoDB 7 instance. In one terminal run the backend, then run the frontend in a second terminal.

```sh
cd backend
test -f .env || cp .env.example .env
npm ci
npm run dev
```

```sh
cd frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The dev and preview servers proxy `/api` to the local backend at port 3001. The health endpoint is `/api/health`. Keep the database on loopback or provide an authenticated connection URI. Never put a wallet secret in an environment file.

## Configuration

For native development, start with the [backend settings](backend/.env.example) and [frontend build settings](frontend/.env.example). For Compose, supply overrides through the shell or a `.env` file beside [docker-compose.yml](docker-compose.yml). Rebuild the frontend after changing a `VITE_` setting.

| Setting | Behaviour |
| --- | --- |
| `APP_ORIGIN` | Defaults to `http://localhost:3000`. The equivalent IPv4 loopback origin is accepted for local development. |
| `HOST`, `PORT` | Native API defaults to `127.0.0.1` and `3001`. |
| `API_UPSTREAM` | The frontend container reads this at startup. Set it to the internal API host and port, without a scheme or path. Compose uses `backend:3001`. |
| `MONGO_URL_FILE`, `MONGO_URL`, `DB_NAME` | The file takes precedence. Native defaults are `mongodb://127.0.0.1:27017` and `p2p_medical_demo`. |
| `BSV_NETWORK` | Defaults to `both`. Set to `testnet` or `mainnet` to restrict the server. A mainnet-only host still requires the user to explicitly select Mainnet. |
| `BSV_TESTNET_BROADCASTER_URL`, `BSV_MAINNET_BROADCASTER_URL` | Separate broadcaster base URLs for public proofs. See [backend defaults](backend/.env.example). The legacy `BSV_BROADCASTER_URL` applies only to testnet. |
| `VITE_UHRP_PROVIDERS`, `VITE_MAINNET_UHRP_PROVIDERS` | Optional comma-separated HTTPS origins without trailing slashes for testnet and mainnet respectively, set at build time. Leave empty to offer only the demo server. |

The health endpoint lists enabled networks in `networks`. The app sends `X-BSV-Network` on sign-in and each authenticated request. A missing header selects testnet for backwards compatibility. Disabled and unknown networks are rejected. In an existing native installation, change `BSV_NETWORK=testnet` to `BSV_NETWORK=both` in the backend environment and restart the API to offer both.

## What the demo records

- **Sign-in.** A wallet signs a single-use challenge bound to its identity, the origin and the selected network. The challenge expires in two minutes. The server stores a hash of the 30-minute session token. The browser keeps its token in memory. Refreshing the page requires reconnecting. Logging out discards the token and requests server revocation.
- **Network separation.** Testnet and mainnet have separate sessions, profiles, directories, shares, encrypted files, view reports and proof records. Existing signed testnet shares keep their original format. Mainnet shares use a distinct signed message so the same signature cannot be reused across networks.
- **Directory.** Profiles live in MongoDB. Doctor aliases and public keys are searchable by signed-in wallets. Participants can resolve each other’s aliases. Resetting a profile removes that directory entry. Existing shares and reports remain.
- **Sharing.** The wallet encrypts file contents and file details separately for the recipient and signs a record binding both identities, the ciphertext hash, encrypted details, share ID, storage mode and expiry. The server checks the signature. Only participants can query the share. The recipient verifies the signature and checks the encrypted bytes before file decryption.
- **Storage.** The demo server stores ciphertext by default. It denies reads after expiry and uses an asynchronous MongoDB TTL index for cleanup. Encrypted details, the participants’ keys, hash, timestamps and reports remain in the database. A downloaded copy stays on the recipient’s device. Expiry cannot revoke an existing copy.
- **Views.** The server stores reported views. Only the authenticated recipient can submit one. A repeated report with the same ID has no further effect. The inbox shows unexpired shares without a reported view. Audit orders shares by latest activity and exposes a paginated view history. Views outside the app and failed reports may be missing.
- **Trust.** The wallet holds the keys. The browser processes plaintext, so users must trust the site operator and the code served to their device. A wallet permission grant can cover later requests from that origin. The server sees sharing relationships and timing and can withhold data. Treat role labels, view reports and file contents as unverified claims.

## Optional integrations

**External storage.** Configure trusted providers separately for each network. Each payment requires approval of the provider, network and amount in the app. The SDK uploads ciphertext with a generic MIME type to each selected provider. Every selected destination must succeed. Retrying in the same screen reuses confirmed uploads. Closing the screen can leave an orphaned copy or a provider charge. Providers must support the SDK quote, upload and file lookup operations and serve ciphertext at their own CDN path. Add required provider and upload origins to the Content Security Policy in [nginx.conf](frontend/nginx.conf). Retention is requested from these providers and cannot be guaranteed by the demo.

**MessageBox.** The receipt lets the sender request an encrypted notification through an external MessageBox service. The request allows no payment. The service sees wallet addresses, the network-specific mailbox and message timing. A delivery response does not prove the recipient opened the message. The inbox reads from the demo API on refresh.

**Public proof.** The sender can opt to create a one-satoshi PushDrop output plus wallet fees. It contains a commitment to the signed record fields, a derived locking key and a signature. It omits aliases, file details, direct identity keys, content addresses and share IDs. Transaction inputs, output values and timing are public and may be linkable. The API validates the script and sender, locates the actual output index, saves the signed transaction and submits it to the broadcaster for the signed-in network. It checks that broadcaster for a matching transaction seen on the network or later without competing transactions. Checking a pending proof resubmits the same signed bytes without creating another payment. This is a zero-confirmation observation. It cannot establish receipt, decryption or clinical accuracy and assumes no miner collusion.

## Upgrading from v1

Version 2 changes the API, authentication and deployment settings. The old open submission, lookup, CDN update and broadcast routes have been retired. The [standalone service examples](services/README.md) have their own operator authentication and are outside the main stack.

1. Back up the existing MongoDB database. Keep its connection settings and database name if reusing the instance. The new API writes to `demo_*` collections. It leaves `identities`, `medical_tokens` and `audit_events` untouched and excludes them from queries. Each participant needs a fresh synthetic profile on each network they use.
2. Set `APP_ORIGIN` to the exact public HTTPS origin of the frontend. For a containerised API, bind `HOST=0.0.0.0` on the private network. Replace the legacy `BSV_NETWORK=main` with `both`, `testnet` or `mainnet`. Remove obsolete Vite host and API URL overrides.
3. Pin both images to the same release tag, for example `ghcr.io/bsv-blockchain-demos/p2p-medical-backend:v2.0.0` and `ghcr.io/bsv-blockchain-demos/p2p-medical-frontend:v2.0.0`. Point `API_UPSTREAM` at the internal API service. Route the browser to the frontend on port 3000.
4. Check `/api/health` through the frontend. With both networks enabled, expect `"networks":["testnet","mainnet"]`. Sign in on Testnet, share the built-in sample and open it from the second wallet. This check requires no payment.

## Testing

For a full local check, set `MONGO_TEST_URL` to a dedicated local MongoDB instance that permits temporary test databases. The integration suites create and drop randomly named databases. They exercise both network settings with disposable SDK wallets and simulated external destinations. No live payments or broadcasts are needed. The React tests use jsdom to exercise both roles, including sign-in, consent, pagination, failed requests, proof states and logout. Without this variable the database tests are skipped. See the [interface checks](frontend/test/ui-states.md) for the state and browser checklist.

```sh
export MONGO_TEST_URL=mongodb://127.0.0.1:27017
for project in backend frontend services/message-box services/uhrp-storage
do
  npm --prefix "$project" ci --ignore-scripts --no-audit --no-fund
  npm --prefix "$project" run build
  npm --prefix "$project" test
done
docker compose config --quiet
docker compose build
```

## Licence

The original project documentation declares MIT. No standalone licence file is included.
